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
        # Use container name from Portainer response (actual name from Docker)
        actual_container_name = container_result.get("container_name", container_name)
        new_session.container_id = container_result["container_id"]
        new_session.container_name = actual_container_name
        new_session.code_server_url = code_server_url
        
        # Wait for container to be ready (check HTTP endpoint)
        logger.info(f"Waiting for container {container_result['container_id']} to be ready...")
        max_attempts = 30  # Maximum 30 attempts
        check_interval = 2  # Check every 2 seconds
        container_ready = False
        
        for attempt in range(1, max_attempts + 1):
            # First check if container is running
            container_status = await portainer.get_container_status(container_result["container_id"])
            
            if container_status == "running":
                # Container is running, check HTTP endpoint
                is_http_ready = await portainer.check_container_http_health(code_server_url, timeout=3.0)
                
                if is_http_ready:
                    logger.info(f"Container {container_result['container_id']} is ready (HTTP endpoint available) after {attempt} attempts")
                    container_ready = True
                    break
                else:
                    logger.debug(f"Container {container_result['container_id']} is running but HTTP endpoint not ready yet (attempt {attempt}/{max_attempts})")
            else:
                logger.debug(f"Container {container_result['container_id']} status is {container_status}, waiting... (attempt {attempt}/{max_attempts})")
            
            # Wait before next attempt
            if attempt < max_attempts:
                await asyncio.sleep(check_interval)
        
        if not container_ready:
            logger.warning(f"Container {container_result['container_id']} did not become ready within {max_attempts * check_interval} seconds, but continuing...")
            # Still update session status to RUNNING even if HTTP check failed
            # (container might be ready but HTTP check failed due to network config)
        
        # Update session status
        new_session.status = SessionStatus.RUNNING
        new_session.started_at = datetime.utcnow()
        new_session.last_activity_at = datetime.utcnow()
        
        db.commit()
        db.refresh(new_session)
        
        logger.info(f"Session {session_id} created successfully with container {container_result['container_id']} (name: {actual_container_name}, ready: {container_ready})")
        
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
            "host_port": new_session.host_port,
            "ready": container_ready  # Indicate if container HTTP endpoint is ready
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

@router.get("/{session_id}/health")
async def check_session_health(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Check if session container is ready (HTTP endpoint is available)"""
    session = db.query(SessionModel).filter(
        SessionModel.id == session_id,
        SessionModel.user_id == current_user.id
    ).first()
    
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Сессия не найдена"
        )
    
    if not session.code_server_url:
        return {
            "ready": False,
            "status": session.status.value,
            "message": "URL контейнера не настроен"
        }
    
    if not session.container_id:
        return {
            "ready": False,
            "status": session.status.value,
            "message": "Контейнер не создан"
        }
    
    portainer = PortainerClient()
    
    # First check if container is running via Portainer API
    container_status = await portainer.get_container_status(session.container_id)
    
    if container_status != "running":
        logger.debug(f"Container {session.container_id} status is {container_status}, not running")
        return {
            "ready": False,
            "status": session.status.value,
            "message": f"Контейнер не запущен (статус: {container_status})"
        }
    
    # Container is running, now check HTTP endpoint
    # Since backend runs in Docker, we need to use host.docker.internal or check from host
    # For now, we'll try to check HTTP, but if it fails, we'll still consider it ready if container is running
    # (HTTP check might fail due to network configuration)
    
    check_url = session.code_server_url.rstrip('/') + '/'
    
    # Try to check HTTP endpoint
    # Note: This might fail if backend is in Docker and can't reach host ports
    # In that case, we'll still return ready=True if container is running
    is_http_ready = False
    try:
        is_http_ready = await portainer.check_container_http_health(check_url, timeout=3.0)
    except Exception as e:
        logger.debug(f"HTTP health check failed for {check_url}: {e}")
        # If HTTP check fails but container is running, we'll assume it's ready
        # (might be network configuration issue)
        is_http_ready = False
    
    # Consider container ready if container is running
    # HTTP check is optional - if it fails, we still consider it ready if container is running
    # (HTTP might fail due to Docker networking, but container is still functional)
    is_ready = container_status == "running"
    
    logger.debug(f"Health check for session {session_id}: container_status={container_status}, http_ready={is_http_ready}, final_ready={is_ready}")
    
    return {
        "ready": is_ready,
        "status": session.status.value,
        "code_server_url": check_url if is_ready else None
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

@router.post("/{session_id}/restore")
async def restore_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Restore a stopped session by starting its container"""
    session = db.query(SessionModel).filter(
        SessionModel.id == session_id,
        SessionModel.user_id == current_user.id
    ).first()
    
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Сессия не найдена"
        )
    
    # Only allow restoration of stopped sessions
    if session.status != SessionStatus.STOPPED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Можно восстановить только остановленные сессии. Текущий статус: {session.status.value}"
        )
    
    # Check if container exists
    if not session.container_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Контейнер для этой сессии не найден. Невозможно восстановить сессию."
        )
    
    try:
        portainer = PortainerClient()
        
        # Check container status
        container_status = await portainer.get_container_status(session.container_id)
        
        if container_status is None:
            # Container doesn't exist
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Контейнер не найден. Невозможно восстановить сессию."
            )
        
        if container_status == "running":
            # Container is already running, just update session status
            logger.info(f"Container {session.container_id} is already running, updating session status")
            session.status = SessionStatus.RUNNING
            session.started_at = datetime.utcnow()
            session.last_activity_at = datetime.utcnow()
            db.commit()
            
            return {
                "id": session.id,
                "status": session.status.value,
                "message": "Сессия уже запущена",
                "code_server_url": session.code_server_url.rstrip('/') + '/' if session.code_server_url else None
            }
        
        if container_status not in ["exited", "stopped", "created"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Невозможно восстановить сессию. Статус контейнера: {container_status}"
            )
        
        # Start the container
        started = await portainer.start_container(session.container_id)
        
        if not started:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Не удалось запустить контейнер"
            )
        
        # Wait a bit for container to fully start
        await asyncio.sleep(2)
        
        # Update session status
        session.status = SessionStatus.RUNNING
        session.started_at = datetime.utcnow()
        session.last_activity_at = datetime.utcnow()
        # Clear stopped_at since we're restarting
        session.stopped_at = None
        
        db.commit()
        db.refresh(session)
        
        logger.info(f"Session {session_id} restored successfully")
        
        # Ensure code_server_url ends with slash in response
        response_url = session.code_server_url
        if response_url and not response_url.endswith('/'):
            response_url += '/'
        
        return {
            "id": session.id,
            "status": session.status.value,
            "code_server_url": response_url,
            "message": "Сессия успешно восстановлена"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error restoring session {session_id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Ошибка при восстановлении сессии: {str(e)}"
        )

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
