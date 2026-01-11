"""
VSCode Farm Backend - FastAPI Application
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from init_db import init_database
from routers import auth, sessions, admin, profile

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifespan events: startup and shutdown"""
    # Startup: Initialize database and create admin user if needed
    print("Initializing database...")
    try:
        init_database()
    except Exception as e:
        print(f"Warning: Database initialization failed: {e}")
        # Don't fail startup, but log the error
    
    yield
    
    # Shutdown: cleanup if needed
    print("Shutting down...")

app = FastAPI(
    title="VSCode Farm API",
    description="Backend API for VSCode Farm",
    version="1.0.0",
    lifespan=lifespan
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://frontend:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
try:
    app.include_router(auth.router)
    print("✓ Auth router registered")
except Exception as e:
    print(f"✗ Error registering auth router: {e}")

try:
    app.include_router(sessions.router)
    print("✓ Sessions router registered")
except Exception as e:
    print(f"✗ Error registering sessions router: {e}")

try:
    app.include_router(admin.router)
    print("✓ Admin router registered")
except Exception as e:
    print(f"✗ Error registering admin router: {e}")

try:
    app.include_router(profile.router)
    print("✓ Profile router registered")
except Exception as e:
    print(f"✗ Error registering profile router: {e}")

@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "healthy"}

@app.get("/api/routes")
async def list_routes():
    """List all registered routes (for debugging)"""
    routes = []
    for route in app.routes:
        if hasattr(route, "path") and hasattr(route, "methods"):
            routes.append({
                "path": route.path,
                "methods": list(route.methods)
            })
    return {"routes": routes}

@app.get("/")
async def root():
    """Root endpoint"""
    return {"message": "VSCode Farm Backend API"}
