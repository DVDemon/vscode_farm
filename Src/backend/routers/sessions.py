"""
Session management routes
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel
from database import get_db
from models import User, Session as SessionModel, SessionStatus
from routers.auth import get_current_user
from datetime import datetime
import uuid
import os
import logging
import asyncio
from portainer_client import PortainerClient
from port_manager import find_port_for_session

logger = logging.getLogger(__name__)

# Configuration
# Default to custom built image, fallback to base image if not built
VSCODE_IMAGE = os.getenv("VSCODE_IMAGE", "vsfarm-vscode:latest")
VSCODE_PORT = 8080
CODESERVER_BASE_URL = os.getenv("CODESERVER_BASE_URL", "http://localhost")

router = APIRouter(prefix="/api/v1/sessions", tags=["sessions"])

class SessionCreate(BaseModel):
    name: Optional[str] = None
    git_repository_url: Optional[str] = None
    git_branch: Optional[str] = "main"

class SessionResponse(BaseModel):
    id: str
    name: Optional[str]
    status: str
    created_at: str
    last_activity_at: Optional[str]
    total_uptime_seconds: int
    code_server_url: Optional[str]
    resource_usage: Optional[dict] = None

class SessionsListResponse(BaseModel):
    sessions: List[SessionResponse]
    total: int

def calculate_uptime(session: SessionModel) -> int:
    """Calculate total uptime in seconds for a session"""
    total_seconds = session.total_uptime_seconds or 0
    
    # If session is running, add current session time
    if session.status == SessionStatus.RUNNING and session.started_at:
        now = datetime.utcnow()
        if session.started_at.tzinfo:
            # Handle timezone-aware datetime
            from datetime import timezone
            if now.tzinfo is None:
                now = now.replace(tzinfo=timezone.utc)
        current_session_seconds = int((now - session.started_at).total_seconds())
        total_seconds += current_session_seconds
    
    return total_seconds

@router.get("/", response_model=SessionsListResponse)
async def get_sessions(
    status_filter: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get list of user's sessions"""
    query = db.query(SessionModel).filter(SessionModel.user_id == current_user.id)
    
    if status_filter:
        try:
            status_enum = SessionStatus(status_filter)
            query = query.filter(SessionModel.status == status_enum)
        except ValueError:
            pass
    
    total = query.count()
    sessions = query.order_by(SessionModel.created_at.desc()).offset(offset).limit(limit).all()
    
    return {
        "sessions": [
            {
                "id": s.id,
                "name": s.name,
                "status": s.status.value,
                "created_at": s.created_at.isoformat() if s.created_at else "",
                "last_activity_at": s.last_activity_at.isoformat() if s.last_activity_at else None,
                "total_uptime_seconds": calculate_uptime(s),
                "code_server_url": s.code_server_url.rstrip('/') + '/' if s.code_server_url else None,
                "resource_usage": None  # TODO: получить из ResourceUsage
            }
            for s in sessions
        ],
        "total": total
    }

@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_session(
    session_data: SessionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Create a new session and container"""
    # TODO: Проверка лимитов сессий
    
    session_id = str(uuid.uuid4())
    container_name = f"vscode-{current_user.username}-{session_id[:8]}"
    
    # Create session record
    new_session = SessionModel(
        id=session_id,
        user_id=current_user.id,
        name=session_data.name or f"Session {session_id[:8]}",
        git_repository_url=session_data.git_repository_url,
        git_branch=session_data.git_branch or "main",
        status=SessionStatus.CREATING,
        created_at=datetime.utcnow()
    )
    
    db.add(new_session)
    db.commit()
    db.refresh(new_session)
    
    try:
        # Create container via Portainer API
        portainer = PortainerClient()
        
        # Prepare environment variables
        env_vars = {
            "SESSION_ID": session_id,
            "USER_ID": str(current_user.id),
            "USERNAME": current_user.username,
        }
        
        # Add Git repository info if provided
        if session_data.git_repository_url:
            env_vars["GIT_REPOSITORY_URL"] = session_data.git_repository_url
            env_vars["GIT_BRANCH"] = session_data.git_branch or "main"
        
        # Prepare volumes (mount workspace directory)
        # Volume format: "host_path:container_path"
        workspace_volume = f"vscode_workspace_{session_id}:/app/workspace"
        volumes = [workspace_volume]
        
        # Mount SSH keys if user has them
        if current_user.ssh_public_key:
            ssh_key_path = os.getenv("SSH_KEYS_PATH", "/app/ssh_keys")
            ssh_volume = f"{ssh_key_path}/user_{current_user.id}:/home/coder/.ssh:ro"
            volumes.append(ssh_volume)
        
        # Get a unique port for this session
        host_port = await find_port_for_session(db, portainer)
        
        # Save port to session before creating container
        new_session.host_port = host_port
        db.commit()
        
        # Create container with the assigned port
        container_result = await portainer.create_container(
            container_name=container_name,
            image=VSCODE_IMAGE,
            environment_vars=env_vars,
            volumes=volumes,
            ports={f"{VSCODE_PORT}/tcp": host_port},  # Use assigned unique port
            network=None,  # Use default network from PortainerClient
            command=["code-server", "--bind-addr", "0.0.0.0:8080", "--auth", "none", "/app/workspace"]
        )
        
        # Wait a bit for container to start
        await asyncio.sleep(2)
        
        # Generate code-server URL using the assigned port (with trailing slash)
        # Remove any trailing slashes from base URL first
        base_url = CODESERVER_BASE_URL.rstrip('/')
        
        if base_url.startswith("http://") or base_url.startswith("https://"):
            # Base URL already has protocol
            code_server_url = f"{base_url}:{host_port}/"
        else:
            # Add http:// protocol
            code_server_url = f"http://{base_url}:{host_port}/"
        
        # Double-check: ensure URL ends with slash (should already have it, but just in case)
        if not code_server_url.endswith('/'):
            code_server_url += '/'
        
        logger.debug(f"Generated code_server_url: {code_server_url}")
        
        # Update session with container info
        new_session.container_id = container_result["container_id"]
        new_session.container_name = container_name
        new_session.status = SessionStatus.RUNNING
        new_session.code_server_url = code_server_url
        new_session.started_at = datetime.utcnow()
        new_session.last_activity_at = datetime.utcnow()
        
        db.commit()
        db.refresh(new_session)
        
        logger.info(f"Session {session_id} created successfully with container {container_result['container_id']}")
        
        # Ensure code_server_url ends with slash in response
        response_url = new_session.code_server_url
        if response_url and not response_url.endswith('/'):
            response_url += '/'
        
        return {
            "id": new_session.id,
            "status": new_session.status.value,
            "created_at": new_session.created_at.isoformat(),
            "code_server_url": response_url,
            "container_id": new_session.container_id,
            "container_name": new_session.container_name,
            "host_port": new_session.host_port
        }
        
    except Exception as e:
        logger.error(f"Error creating container for session {session_id}: {e}")
        
        # Release the port if it was assigned
        if new_session.host_port:
            new_session.host_port = None
        
        # Update session status to error
        new_session.status = SessionStatus.ERROR
        new_session.error_message = str(e)
        db.commit()
        
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Ошибка при создании контейнера: {str(e)}"
        )

@router.get("/history")
async def get_session_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get session history"""
    sessions = db.query(SessionModel).filter(
        SessionModel.user_id == current_user.id
    ).order_by(SessionModel.created_at.desc()).all()
    
    return {
        "sessions": [
            {
                "id": s.id,
                "name": s.name,
                "status": s.status.value,
                "created_at": s.created_at.isoformat() if s.created_at else "",
                "last_activity_at": s.last_activity_at.isoformat() if s.last_activity_at else None,
                "total_uptime_seconds": calculate_uptime(s),
                "connection_count": 0  # TODO: получить из SessionActivity
            }
            for s in sessions
        ]
    }

@router.get("/{session_id}")
async def get_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get session details"""
    session = db.query(SessionModel).filter(
        SessionModel.id == session_id,
        SessionModel.user_id == current_user.id
    ).first()
    
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Сессия не найдена"
        )
    
    return {
        "id": session.id,
        "name": session.name,
        "status": session.status.value,
        "git_repository_url": session.git_repository_url,
        "created_at": session.created_at.isoformat() if session.created_at else None,
        "code_server_url": session.code_server_url.rstrip('/') + '/' if session.code_server_url else None,
        "resource_usage": None  # TODO: получить из ResourceUsage
    }

@router.post("/{session_id}/stop")
async def stop_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Stop a session and its container"""
    session = db.query(SessionModel).filter(
        SessionModel.id == session_id,
        SessionModel.user_id == current_user.id
    ).first()
    
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Сессия не найдена"
        )
    
    if session.status == SessionStatus.STOPPED:
        return {
            "id": session.id,
            "status": session.status.value,
            "message": "Сессия уже остановлена"
        }
    
    # Stop container via Portainer API if container exists
    if session.container_id:
        try:
            portainer = PortainerClient()
            stopped = await portainer.stop_container(session.container_id)
            
            if stopped:
                logger.info(f"Container {session.container_id} stopped successfully")
            else:
                logger.warning(f"Failed to stop container {session.container_id}, but updating session status")
        except Exception as e:
            logger.error(f"Error stopping container {session.container_id}: {e}")
            # Continue to update session status even if container stop failed
    else:
        logger.warning(f"Session {session_id} has no container_id, skipping container stop")
    
    # Calculate and update uptime
    stopped_at = datetime.utcnow()
    if session.started_at:
        # Calculate time difference
        if session.started_at.tzinfo:
            from datetime import timezone
            if stopped_at.tzinfo is None:
                stopped_at = stopped_at.replace(tzinfo=timezone.utc)
        session_duration = int((stopped_at - session.started_at).total_seconds())
        # Add to existing uptime
        session.total_uptime_seconds = (session.total_uptime_seconds or 0) + session_duration
    
    # Update session status
    session.status = SessionStatus.STOPPED
    session.stopped_at = stopped_at
    db.commit()
    
    return {
        "id": session.id,
        "status": session.status.value,
        "stopped_at": session.stopped_at.isoformat() if session.stopped_at else None
    }

@router.delete("/{session_id}")
async def delete_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Delete a stopped or error session"""
    session = db.query(SessionModel).filter(
        SessionModel.id == session_id,
        SessionModel.user_id == current_user.id
    ).first()
    
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Сессия не найдена"
        )
    
    # Only allow deletion of stopped or error sessions
    if session.status not in [SessionStatus.STOPPED, SessionStatus.ERROR]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Нельзя удалить сессию со статусом {session.status.value}. Остановите сессию перед удалением."
        )
    
    # Remove container via Portainer API if container exists
    if session.container_id:
        try:
            portainer = PortainerClient()
            removed = await portainer.remove_container(session.container_id)
            
            if removed:
                logger.info(f"Container {session.container_id} removed successfully")
            else:
                logger.warning(f"Failed to remove container {session.container_id}, but continuing with session deletion")
        except Exception as e:
            logger.error(f"Error removing container {session.container_id}: {e}")
            # Continue with session deletion even if container removal failed
            # (container might already be removed)
    
    # Release the port if it was assigned
    if session.host_port:
        logger.info(f"Releasing port {session.host_port} for session {session_id}")
        # Port will be automatically available when session is deleted
    
    # Delete session record
    db.delete(session)
    db.commit()
    
    logger.info(f"Session {session_id} deleted successfully")
    
    return {
        "id": session_id,
        "message": "Сессия успешно удалена"
    }

@router.get("/{session_id}/download")
async def get_download_url(
    session_id: str,
    path: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get download URL for session files"""
    session = db.query(SessionModel).filter(
        SessionModel.id == session_id,
        SessionModel.user_id == current_user.id
    ).first()
    
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Сессия не найдена"
        )
    
    # TODO: Создать архив и вернуть URL для скачивания
    
    return {
        "download_url": f"http://localhost:8000/api/v1/sessions/{session_id}/download/file?path={path or ''}",
        "expires_at": (datetime.utcnow().timestamp() + 3600)  # 1 час
    }
