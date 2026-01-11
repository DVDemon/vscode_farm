"""
Database initialization script
Creates default admin user if no users exist
"""
import hashlib
import os
from database import engine, Base, SessionLocal
from models import User, UserRole

def hash_password(password: str) -> str:
    """Hash password using SHA256"""
    return hashlib.sha256(password.encode()).hexdigest()

def init_database():
    """Initialize database: create tables and default admin user"""
    # Create all tables
    Base.metadata.create_all(bind=engine)
    
    db = SessionLocal()
    
    try:
        # Check and add host_port column if it doesn't exist (migration)
        from sqlalchemy import text, inspect
        try:
            inspector = inspect(engine)
            columns = [col['name'] for col in inspector.get_columns('sessions')]
            
            if 'host_port' not in columns:
                print("Adding host_port column to sessions table...")
                db.execute(text("ALTER TABLE sessions ADD COLUMN host_port INTEGER"))
                db.commit()
                # Add unique index separately
                try:
                    db.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_sessions_host_port ON sessions(host_port)"))
                    db.commit()
                except Exception as idx_error:
                    # Index might already exist or column might have NULL values
                    print(f"  Note: Could not create unique index (might already exist): {idx_error}")
                print("✓ Added host_port column to sessions table")
        except Exception as migration_error:
            # Table might not exist yet, or column might already exist
            print(f"  Note: Migration check: {migration_error}")
            db.rollback()
        
        # Check if any users exist
        user_count = db.query(User).count()
        
        if user_count == 0:
            # Create default admin user
            default_password = os.getenv("ADMIN_DEFAULT_PASSWORD", "admin")
            admin_user = User(
                username="admin",
                password_hash=hash_password(default_password),
                role=UserRole.ADMIN,
                is_active=True,
                must_change_password=True,  # Admin must change password on first login
                email=None
            )
            db.add(admin_user)
            db.commit()
            print(f"✓ Created default admin user: admin")
            print(f"  Default password: {default_password}")
            print(f"  ⚠️  IMPORTANT: Change password on first login!")
        else:
            print(f"✓ Database already initialized ({user_count} users exist)")
            
    except Exception as e:
        print(f"✗ Error initializing database: {e}")
        db.rollback()
        raise
    finally:
        db.close()

if __name__ == "__main__":
    init_database()
