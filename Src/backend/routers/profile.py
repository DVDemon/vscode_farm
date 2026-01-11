"""
User profile routes (SSH keys, etc.)
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional, Tuple
from database import get_db
from models import User
from routers.auth import get_current_user
from datetime import datetime
import re

router = APIRouter(prefix="/api/v1/profile", tags=["profile"])

class SSHKeyInfo(BaseModel):
    has_ssh_key: bool
    ssh_key_updated_at: Optional[str] = None
    key_type: Optional[str] = None
    key_preview: Optional[str] = None

class SSHKeyUpdate(BaseModel):
    ssh_public_key: str
    providers: list[str] = []

class SSHKeyVerify(BaseModel):
    provider: str

def validate_ssh_key(key: str) -> Tuple[bool, Optional[str]]:
    """Validate SSH public key format"""
    key = key.strip()
    
    # Check for common SSH key types
    ssh_key_patterns = [
        r'^ssh-rsa ',
        r'^ssh-ed25519 ',
        r'^ssh-dss ',
        r'^ecdsa-sha2-nistp256 ',
        r'^ecdsa-sha2-nistp384 ',
        r'^ecdsa-sha2-nistp521 ',
    ]
    
    for pattern in ssh_key_patterns:
        if re.match(pattern, key):
            return True, None
    
    return False, "Неверный формат SSH ключа. Ключ должен начинаться с ssh-rsa, ssh-ed25519 и т.д."

@router.get("/ssh-key", response_model=SSHKeyInfo)
async def get_ssh_key(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get SSH key information for current user"""
    has_key = current_user.ssh_public_key is not None and current_user.ssh_public_key.strip() != ""
    
    key_type = None
    key_preview = None
    
    if has_key:
        key = current_user.ssh_public_key.strip()
        if key.startswith("ssh-rsa"):
            key_type = "RSA"
        elif key.startswith("ssh-ed25519"):
            key_type = "ED25519"
        elif key.startswith("ssh-dss"):
            key_type = "DSA"
        elif key.startswith("ecdsa"):
            key_type = "ECDSA"
        
        # Show first 50 characters as preview
        key_preview = key[:50] + "..." if len(key) > 50 else key
    
    return {
        "has_ssh_key": has_key,
        "ssh_key_updated_at": current_user.ssh_key_updated_at.isoformat() if current_user.ssh_key_updated_at else None,
        "key_type": key_type,
        "key_preview": key_preview
    }

@router.put("/ssh-key")
async def update_ssh_key(
    key_data: SSHKeyUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Update SSH key for current user"""
    # Validate SSH key format
    is_valid, error_msg = validate_ssh_key(key_data.ssh_public_key)
    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=error_msg or "Неверный формат SSH ключа"
        )
    
    # Validate providers
    valid_providers = ["github", "gitlab"]
    for provider in key_data.providers:
        if provider not in valid_providers:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Неверный провайдер: {provider}. Допустимые: {', '.join(valid_providers)}"
            )
    
    # Update user's SSH key
    current_user.ssh_public_key = key_data.ssh_public_key.strip()
    current_user.ssh_key_updated_at = datetime.utcnow()
    db.commit()
    
    # TODO: Обновить SSH ключи во всех активных сессиях пользователя
    
    return {
        "message": "SSH ключ успешно обновлен",
        "ssh_key_updated_at": current_user.ssh_key_updated_at.isoformat(),
        "updated_sessions_count": 0  # TODO: вернуть реальное количество
    }

@router.post("/ssh-key/verify")
async def verify_ssh_key(
    verify_data: SSHKeyVerify,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Verify SSH key connectivity (admin only)"""
    if not current_user.ssh_public_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="SSH ключ не настроен"
        )
    
    valid_providers = ["github", "gitlab"]
    if verify_data.provider not in valid_providers:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Неверный провайдер: {verify_data.provider}"
        )
    
    # TODO: Создать тестовый контейнер и проверить SSH подключение
    # Для GitHub: ssh -T git@github.com
    # Для GitLab: ssh -T git@gitlab.com
    
    return {
        "status": "error",
        "message": "Проверка SSH ключа еще не реализована",
        "provider": verify_data.provider
    }

@router.delete("/ssh-key")
async def delete_ssh_key(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Delete SSH key for current user"""
    current_user.ssh_public_key = None
    current_user.ssh_key_updated_at = None
    db.commit()
    
    return {"message": "SSH ключ успешно удален"}
