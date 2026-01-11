"""
Database models
"""
from sqlalchemy import Column, Integer, String, Boolean, Enum, DateTime, Text
from sqlalchemy.sql import func
from database import Base
import enum

class UserRole(str, enum.Enum):
    USER = "user"
    ADMIN = "admin"

class SessionStatus(str, enum.Enum):
    CREATING = "creating"
    RUNNING = "running"
    STOPPED = "stopped"
    ERROR = "error"
    REMOVED = "removed"

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(100), unique=True, nullable=False, index=True)
    password_hash = Column(String(64), nullable=False)
    role = Column(Enum(UserRole), nullable=False, default=UserRole.USER)
    email = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    last_login_at = Column(DateTime(timezone=True), nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    must_change_password = Column(Boolean, nullable=False, default=True)
    password_changed_at = Column(DateTime(timezone=True), nullable=True)
    ssh_public_key = Column(Text, nullable=True)
    ssh_key_updated_at = Column(DateTime(timezone=True), nullable=True)

class Session(Base):
    __tablename__ = "sessions"

    id = Column(String(100), primary_key=True, index=True)
    user_id = Column(Integer, nullable=False, index=True)
    name = Column(String(255), nullable=True)
    container_id = Column(String(100), unique=True, nullable=True, index=True)
    container_name = Column(String(255), nullable=True)
    status = Column(Enum(SessionStatus), nullable=False, default=SessionStatus.CREATING, index=True)
    git_repository_url = Column(String(500), nullable=True)
    git_branch = Column(String(100), nullable=True, default="main")
    volume_path = Column(String(500), nullable=True)
    code_server_url = Column(String(500), nullable=True)
    host_port = Column(Integer, nullable=True, unique=True, index=True)  # Unique host port for this session
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    stopped_at = Column(DateTime(timezone=True), nullable=True)
    last_activity_at = Column(DateTime(timezone=True), nullable=True, index=True)
    total_uptime_seconds = Column(Integer, nullable=False, default=0)
    cpu_limit = Column(String(10), nullable=True)
    memory_limit_mb = Column(Integer, nullable=True)
    disk_limit_mb = Column(Integer, nullable=True)
    error_message = Column(Text, nullable=True)
