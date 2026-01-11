"""
Admin routes
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel
from database import get_db
from models import User, Session as SessionModel, SessionStatus, UserRole
from routers.auth import get_current_user
from routers.sessions import calculate_uptime
from datetime import datetime

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])

def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Require admin role"""
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Недостаточно прав для выполнения операции"
        )
    return current_user

class AdminSessionResponse(BaseModel):
    id: str
    name: Optional[str]
    status: str
    user: dict
    created_at: str
    last_activity_at: Optional[str]
    total_uptime_seconds: int
    resource_usage: Optional[dict] = None

class AdminSessionsListResponse(BaseModel):
    sessions: List[AdminSessionResponse]
    total: int

@router.get("/sessions", response_model=AdminSessionsListResponse)
async def get_all_sessions(
    user_id: Optional[int] = None,
    status_filter: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Get all sessions in the system (admin only)"""
    query = db.query(SessionModel)
    
    if user_id:
        query = query.filter(SessionModel.user_id == user_id)
    
    if status_filter:
        try:
            status_enum = SessionStatus(status_filter)
            query = query.filter(SessionModel.status == status_enum)
        except ValueError:
            pass
    
    total = query.count()
    sessions = query.order_by(SessionModel.created_at.desc()).offset(offset).limit(limit).all()
    
    # Get user info for each session
    session_list = []
    for s in sessions:
        user = db.query(User).filter(User.id == s.user_id).first()
        session_list.append({
            "id": s.id,
            "name": s.name,
            "status": s.status.value,
            "user": {
                "id": user.id if user else None,
                "username": user.username if user else "Unknown"
            },
            "created_at": s.created_at.isoformat() if s.created_at else "",
            "last_activity_at": s.last_activity_at.isoformat() if s.last_activity_at else None,
            "total_uptime_seconds": calculate_uptime(s),
            "resource_usage": None  # TODO: получить из ResourceUsage
        })
    
    return {
        "sessions": session_list,
        "total": total
    }

@router.post("/sessions/{session_id}/force-stop")
async def force_stop_session(
    session_id: str,
    create_backup: bool = False,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Force stop a session (admin only)"""
    session = db.query(SessionModel).filter(SessionModel.id == session_id).first()
    
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Сессия не найдена"
        )
    
    # TODO: Создать backup если create_backup = True
    # TODO: Остановить контейнер через Portainer API
    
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
    
    session.status = SessionStatus.STOPPED
    session.stopped_at = stopped_at
    db.commit()
    
    return {
        "id": session.id,
        "status": session.status.value,
        "message": "Сессия остановлена"
    }

@router.get("/users")
async def get_users(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Get list of all users (admin only)"""
    users = db.query(User).all()
    
    return {
        "users": [
            {
                "id": u.id,
                "username": u.username,
                "role": u.role.value,
                "email": u.email,
                "is_active": u.is_active,
                "created_at": u.created_at.isoformat() if u.created_at else None,
                "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None
            }
            for u in users
        ]
    }

class UserCreate(BaseModel):
    username: str
    password: str
    role: str = "user"
    email: Optional[str] = None

class UserUpdate(BaseModel):
    username: Optional[str] = None
    password: Optional[str] = None
    role: Optional[str] = None
    email: Optional[str] = None
    is_active: Optional[bool] = None
    must_change_password: Optional[bool] = None

@router.post("/users", status_code=status.HTTP_201_CREATED)
async def create_user(
    user_data: UserCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Create a new user (admin only)"""
    from auth import hash_password
    
    # Check if username already exists
    existing_user = db.query(User).filter(User.username == user_data.username).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Пользователь с таким логином уже существует"
        )
    
    # Validate role
    try:
        role = UserRole(user_data.role)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Неверная роль пользователя"
        )
    
    new_user = User(
        username=user_data.username,
        password_hash=hash_password(user_data.password),
        role=role,
        email=user_data.email,
        is_active=True,
        must_change_password=True  # User must change password on first login
    )
    
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    
    return {
        "id": new_user.id,
        "username": new_user.username,
        "role": new_user.role.value,
        "email": new_user.email,
        "must_change_password": new_user.must_change_password,
        "created_at": new_user.created_at.isoformat() if new_user.created_at else None
    }

@router.put("/users/{user_id}")
async def update_user(
    user_id: int,
    user_data: UserUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Update a user (admin only)"""
    from auth import hash_password
    
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Пользователь не найден"
        )
    
    if user_data.username is not None:
        # Check if username is already taken by another user
        existing = db.query(User).filter(
            User.username == user_data.username,
            User.id != user_id
        ).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Пользователь с таким логином уже существует"
            )
        user.username = user_data.username
    
    if user_data.password is not None:
        user.password_hash = hash_password(user_data.password)
        user.must_change_password = True  # Require password change if admin changes password
    
    if user_data.role is not None:
        try:
            user.role = UserRole(user_data.role)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Неверная роль пользователя"
            )
    
    if user_data.email is not None:
        user.email = user_data.email
    
    if user_data.is_active is not None:
        user.is_active = user_data.is_active
    
    if user_data.must_change_password is not None:
        user.must_change_password = user_data.must_change_password
    
    db.commit()
    db.refresh(user)
    
    return {
        "id": user.id,
        "username": user.username,
        "role": user.role.value,
        "email": user.email,
        "is_active": user.is_active,
        "must_change_password": user.must_change_password
    }

@router.delete("/users/{user_id}")
async def delete_user(
    user_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Delete a user (admin only)"""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Пользователь не найден"
        )
    
    # TODO: Проверить наличие активных сессий
    
    db.delete(user)
    db.commit()
    
    return {"message": "Пользователь удален"}

@router.get("/config")
async def get_config(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Get system configuration (admin only)"""
    # TODO: Получить из SystemConfig таблицы
    return {
        "max_sessions_total": 100,
        "max_sessions_per_user": 5,
        "default_cpu_limit": 2.0,
        "default_memory_limit_mb": 2048,
        "default_disk_limit_mb": 10240
    }

class ConfigUpdate(BaseModel):
    max_sessions_total: Optional[int] = None
    max_sessions_per_user: Optional[int] = None
    default_cpu_limit: Optional[float] = None
    default_memory_limit_mb: Optional[int] = None
    default_disk_limit_mb: Optional[int] = None

@router.put("/config")
async def update_config(
    config_data: ConfigUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Update system configuration (admin only)"""
    # TODO: Сохранить в SystemConfig таблицу
    return {
        "message": "Конфигурация обновлена",
        "config": config_data.dict(exclude_unset=True)
    }

@router.get("/backups")
async def get_backups(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Get list of backups (admin only)"""
    # TODO: Получить из Backup таблицы
    return {
        "backups": []
    }
