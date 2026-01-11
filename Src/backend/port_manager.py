"""
Port management for VSCode sessions
"""
import os
import random
import logging
from typing import List
from sqlalchemy.orm import Session
from models import Session as SessionModel
from portainer_client import PortainerClient

logger = logging.getLogger(__name__)

# Port range configuration
PORT_MIN = int(os.getenv("VSCODE_PORT_MIN", "10000"))
PORT_MAX = int(os.getenv("VSCODE_PORT_MAX", "20000"))
MAX_PORT_RETRIES = 100  # Maximum attempts to find an available port


async def get_available_port(db: Session, portainer: PortainerClient) -> int:
    """
    Get an available port for a new session.
    Checks both database (existing sessions) and Portainer (running containers).
    
    Returns:
        int: Available port number
    """
    # Get all used ports from database
    used_ports = set()
    existing_sessions = db.query(SessionModel.host_port).filter(
        SessionModel.host_port.isnot(None)
    ).all()
    used_ports.update([port[0] for port in existing_sessions if port[0] is not None])
    
    # Try to get running containers from Portainer to check their ports
    try:
        # Get list of containers from Portainer
        containers = await portainer.list_containers(all=True)
        if containers:
            for container in containers:
                # Extract port mappings from container info
                if "Ports" in container:
                    for port_info in container.get("Ports", []):
                        if "PublicPort" in port_info and port_info["PublicPort"]:
                            used_ports.add(port_info["PublicPort"])
    except Exception as e:
        logger.warning(f"Could not get container list from Portainer: {e}")
        # Continue without Portainer check - database check should be sufficient
    
    # Generate random port in range
    available_ports = set(range(PORT_MIN, PORT_MAX + 1)) - used_ports
    
    if not available_ports:
        raise Exception(f"No available ports in range {PORT_MIN}-{PORT_MAX}")
    
    # Return a random available port
    selected_port = random.choice(list(available_ports))
    logger.info(f"Selected port {selected_port} for new session (used: {len(used_ports)} ports)")
    
    return selected_port


def release_port(db: Session, port: int) -> None:
    """
    Release a port (mark it as available).
    In practice, this just removes the port from the session record.
    """
    # Port will be automatically available when session is deleted or port is cleared
    logger.debug(f"Port {port} released")


async def find_port_for_session(db: Session, portainer: PortainerClient) -> int:
    """
    Find and reserve a port for a new session.
    This is a convenience wrapper around get_available_port.
    
    Returns:
        int: Reserved port number
    """
    port = await get_available_port(db, portainer)
    return port
