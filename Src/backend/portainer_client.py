"""
Portainer API client for container management
"""
import os
import httpx
from typing import Optional, Dict, Any, List
import logging

logger = logging.getLogger(__name__)

PORTAINER_API_URL = os.getenv("PORTAINER_API_URL", "http://portainer:9000/api")
PORTAINER_API_KEY = os.getenv("PORTAINER_API_KEY", "")
DOCKER_NETWORK_NAME = os.getenv("DOCKER_NETWORK_NAME", "vsfarm_network")

# Portainer endpoint ID (обычно 1 для локального Docker)
ENDPOINT_ID = 1


class PortainerClient:
    """Client for interacting with Portainer API"""
    
    def __init__(self):
        self.api_url = PORTAINER_API_URL.rstrip('/')
        self.api_key = PORTAINER_API_KEY
        self.network_name = DOCKER_NETWORK_NAME
        self.endpoint_id = ENDPOINT_ID
        
    def _get_headers(self) -> Dict[str, str]:
        """Get headers for API requests"""
        headers = {
            "Content-Type": "application/json"
        }
        if self.api_key:
            headers["X-API-Key"] = self.api_key
        return headers
    
    async def _get_auth_token(self) -> Optional[str]:
        """Get authentication token from Portainer (if API key is not set)"""
        if self.api_key:
            return None  # Using API key, no need for token
        
        # Try to authenticate with default credentials
        # Note: This is a fallback, API key should be used in production
        auth_url = f"{self.api_url}/auth"
        auth_data = {
            "Username": "admin",
            "Password": "admin"  # Default Portainer password
        }
        
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.post(auth_url, json=auth_data)
                if response.status_code == 200:
                    data = response.json()
                    return data.get("jwt")
        except Exception as e:
            logger.warning(f"Failed to authenticate with Portainer: {e}")
        
        return None
    
    async def create_container(
        self,
        container_name: str,
        image: str,
        environment_vars: Optional[Dict[str, str]] = None,
        volumes: Optional[list] = None,
        ports: Optional[Dict[str, int]] = None,
        network: Optional[str] = None,
        command: Optional[list] = None
    ) -> Dict[str, Any]:
        """
        Create a Docker container via Portainer API
        
        Args:
            container_name: Name for the container
            image: Docker image to use
            environment_vars: Environment variables as dict
            volumes: List of volume mappings
            ports: Port mappings {container_port: host_port}
            network: Network name to connect to
            command: Command to run in container
            
        Returns:
            Dict with container_id and other info
        """
        # Get auth token if needed
        token = await self._get_auth_token()
        headers = self._get_headers()
        if token:
            headers["Authorization"] = f"Bearer {token}"
        
        # Determine network to use
        target_network = network or self.network_name
        
        # Prepare container configuration
        container_config = {
            "Image": image,
            "Env": [
                f"{k}={v}" for k, v in (environment_vars or {}).items()
            ],
            "Cmd": command or [],
            "ExposedPorts": {},
            "HostConfig": {
                "Binds": volumes or [],
                "PortBindings": {},
                "RestartPolicy": {"Name": "unless-stopped"}
            }
        }
        
        # Don't specify network in NetworkingConfig during creation
        # We'll connect to network after container is created and started
        # This avoids "network not found" errors if network doesn't exist yet
        
        # Configure port bindings
        if ports:
            for container_port, host_port in ports.items():
                # Ensure port format is "port/tcp"
                if "/" not in str(container_port):
                    port_key = f"{container_port}/tcp"
                else:
                    port_key = str(container_port)
                
                container_config["ExposedPorts"][port_key] = {}
                # Use empty string for auto-assigned port, or specific port number
                if host_port == 0:
                    container_config["HostConfig"]["PortBindings"][port_key] = [
                        {"HostPort": ""}  # Auto-assign port
                    ]
                else:
                    container_config["HostConfig"]["PortBindings"][port_key] = [
                        {"HostPort": str(host_port)}
                    ]
        
        # Create container
        create_url = f"{self.api_url}/endpoints/{self.endpoint_id}/docker/containers/create"
        create_data = {
            "name": container_name,
            **container_config
        }
        
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.post(
                    create_url,
                    json=create_data,
                    headers=headers
                )
                
                logger.debug(f"Portainer create container response: status={response.status_code}, body={response.text[:500]}")
                
                # Portainer API may return 200 or 201 for successful creation
                if response.status_code in [200, 201]:
                    result = response.json()
                    container_id = result.get("Id") or result.get("id") or result.get("ID")
                    
                    if not container_id:
                        error_text = response.text
                        logger.error(f"Failed to extract container ID from response: {error_text}")
                        raise Exception(f"Portainer API error: Could not extract container ID from response")
                    
                    logger.info(f"Container {container_name} created with ID: {container_id}")
                    
                    # Start the container
                    start_url = f"{self.api_url}/endpoints/{self.endpoint_id}/docker/containers/{container_id}/start"
                    start_response = await client.post(start_url, headers=headers)
                    
                    if start_response.status_code in [200, 204]:
                        # Try to connect container to network if specified (after container is started)
                        if target_network and target_network != "bridge":
                            try:
                                connected = await self._connect_container_to_network(container_id, target_network, headers)
                                if connected:
                                    logger.info(f"Container {container_name} connected to network {target_network}")
                                else:
                                    logger.warning(f"Container started but not connected to network {target_network} (network might not exist)")
                            except Exception as network_error:
                                logger.warning(f"Container started but failed to connect to network {target_network}: {network_error}")
                                # Continue anyway - container is running on default bridge network
                        
                        logger.info(f"Container {container_name} started successfully")
                        
                        # Get actual container name from Portainer API
                        actual_container_name = container_name
                        try:
                            container_info = await self.get_container_info(container_id)
                            if container_info:
                                # Extract name from container info
                                # Docker API returns Names as a list like ["/container_name"]
                                names = container_info.get("Names", [])
                                if names:
                                    # Remove leading slash if present
                                    actual_container_name = names[0].lstrip('/')
                                    logger.debug(f"Got actual container name from Portainer: {actual_container_name}")
                        except Exception as e:
                            logger.warning(f"Failed to get container name from Portainer, using provided name: {e}")
                            # Use provided name as fallback
                        
                        return {
                            "container_id": container_id,
                            "container_name": actual_container_name,
                            "status": "running"
                        }
                    else:
                        logger.warning(f"Container created but failed to start: {start_response.status_code} - {start_response.text}")
                        
                        # Get actual container name from Portainer API even if start failed
                        actual_container_name = container_name
                        try:
                            container_info = await self.get_container_info(container_id)
                            if container_info:
                                names = container_info.get("Names", [])
                                if names:
                                    actual_container_name = names[0].lstrip('/')
                                    logger.debug(f"Got actual container name from Portainer: {actual_container_name}")
                        except Exception as e:
                            logger.warning(f"Failed to get container name from Portainer, using provided name: {e}")
                        
                        # Even if start failed, return container info - it might be started manually later
                        return {
                            "container_id": container_id,
                            "container_name": actual_container_name,
                            "status": "created",
                            "error": f"Failed to start container: {start_response.text}"
                        }
                else:
                    error_text = response.text
                    logger.error(f"Failed to create container: HTTP {response.status_code} - {error_text}")
                    raise Exception(f"Portainer API error (HTTP {response.status_code}): {error_text}")
                    
        except httpx.TimeoutException:
            logger.error("Timeout while creating container")
            raise Exception("Timeout while creating container")
        except Exception as e:
            logger.error(f"Error creating container: {e}")
            raise
    
    async def list_containers(self, all: bool = False) -> List[Dict[str, Any]]:
        """List all containers"""
        token = await self._get_auth_token()
        headers = self._get_headers()
        if token:
            headers["Authorization"] = f"Bearer {token}"
        
        url = f"{self.api_url}/endpoints/{self.endpoint_id}/docker/containers/json"
        if all:
            url += "?all=1"
        
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.get(url, headers=headers)
                if response.status_code == 200:
                    return response.json()
        except Exception as e:
            logger.error(f"Error listing containers: {e}")
        
        return []
    
    async def get_container_info(self, container_id: str) -> Optional[Dict[str, Any]]:
        """Get information about a container"""
        token = await self._get_auth_token()
        headers = self._get_headers()
        if token:
            headers["Authorization"] = f"Bearer {token}"
        
        url = f"{self.api_url}/endpoints/{self.endpoint_id}/docker/containers/{container_id}/json"
        
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.get(url, headers=headers)
                if response.status_code == 200:
                    return response.json()
        except Exception as e:
            logger.error(f"Error getting container info: {e}")
        
        return None
    
    async def stop_container(self, container_id: str) -> bool:
        """Stop a container via Portainer API"""
        token = await self._get_auth_token()
        headers = self._get_headers()
        if token:
            headers["Authorization"] = f"Bearer {token}"
        
        url = f"{self.api_url}/endpoints/{self.endpoint_id}/docker/containers/{container_id}/stop"
        
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.post(url, headers=headers)
                # Portainer API may return 200 or 204 for successful stop
                if response.status_code in [200, 204]:
                    logger.info(f"Container {container_id} stopped successfully")
                    return True
                else:
                    logger.warning(f"Failed to stop container {container_id}: HTTP {response.status_code} - {response.text}")
                    return False
        except Exception as e:
            logger.error(f"Error stopping container {container_id}: {e}")
            return False
    
    async def _ensure_network_exists(self, network_name: str, headers: Dict[str, str]) -> bool:
        """Ensure network exists, create it if it doesn't"""
        # First, check if network exists
        list_url = f"{self.api_url}/endpoints/{self.endpoint_id}/docker/networks"
        
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.get(list_url, headers=headers)
                if response.status_code == 200:
                    networks = response.json()
                    # Check if network exists (by name)
                    for net in networks:
                        if net.get("Name") == network_name:
                            logger.debug(f"Network {network_name} already exists")
                            return True
                
                # Network doesn't exist, create it
                logger.info(f"Network {network_name} not found, creating it...")
                create_url = f"{self.api_url}/endpoints/{self.endpoint_id}/docker/networks/create"
                create_data = {
                    "Name": network_name,
                    "Driver": "bridge"
                }
                
                create_response = await client.post(create_url, json=create_data, headers=headers)
                if create_response.status_code in [200, 201]:
                    logger.info(f"Network {network_name} created successfully")
                    return True
                else:
                    logger.warning(f"Failed to create network {network_name}: {create_response.status_code} - {create_response.text}")
                    return False
        except Exception as e:
            logger.warning(f"Error checking/creating network: {e}")
            return False
    
    async def _connect_container_to_network(self, container_id: str, network_name: str, headers: Dict[str, str]) -> bool:
        """Connect a container to a network"""
        # First ensure network exists
        if not await self._ensure_network_exists(network_name, headers):
            logger.warning(f"Network {network_name} does not exist and could not be created")
            return False
        
        connect_url = f"{self.api_url}/endpoints/{self.endpoint_id}/docker/networks/{network_name}/connect"
        connect_data = {
            "Container": container_id
        }
        
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.post(connect_url, json=connect_data, headers=headers)
                if response.status_code in [200, 204]:
                    logger.debug(f"Container {container_id} connected to network {network_name}")
                    return True
                else:
                    logger.warning(f"Failed to connect container to network {network_name}: {response.status_code} - {response.text}")
                    return False
        except Exception as e:
            logger.warning(f"Error connecting container to network: {e}")
            return False
    
    async def start_container(self, container_id: str) -> bool:
        """Start a stopped container via Portainer API"""
        token = await self._get_auth_token()
        headers = self._get_headers()
        if token:
            headers["Authorization"] = f"Bearer {token}"
        
        url = f"{self.api_url}/endpoints/{self.endpoint_id}/docker/containers/{container_id}/start"
        
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.post(url, headers=headers)
                # Portainer API may return 200, 204, or 304 (not modified) for successful start
                if response.status_code in [200, 204, 304]:
                    logger.info(f"Container {container_id} started successfully")
                    return True
                else:
                    logger.warning(f"Failed to start container {container_id}: HTTP {response.status_code} - {response.text}")
                    return False
        except Exception as e:
            logger.error(f"Error starting container {container_id}: {e}")
            return False
    
    async def get_container_status(self, container_id: str) -> Optional[str]:
        """Get container status (running, stopped, exited, etc.)"""
        container_info = await self.get_container_info(container_id)
        if container_info:
            # Docker API returns State.Status field
            state = container_info.get("State", {})
            return state.get("Status")
        return None
    
    async def check_container_http_health(self, url: str, timeout: float = 5.0) -> bool:
        """
        Check if container HTTP endpoint is available and responding
        
        Args:
            url: Full URL to check (e.g., http://localhost:8080/)
            timeout: Request timeout in seconds
            
        Returns:
            True if endpoint is available, False otherwise
        """
        try:
            # If running in Docker, replace localhost with host.docker.internal
            # This allows backend container to access host ports
            import os
            if os.getenv("DOCKER_ENV") or os.path.exists("/.dockerenv"):
                # We're in Docker, try host.docker.internal first
                if "localhost" in url or "127.0.0.1" in url:
                    # Replace localhost with host.docker.internal
                    url_host = url.replace("http://localhost", "http://host.docker.internal")
                    url_host = url_host.replace("http://127.0.0.1", "http://host.docker.internal")
                    
                    try:
                        async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
                            response = await client.get(url_host, allow_redirects=True)
                            if response.status_code in [200, 301, 302, 307, 308]:
                                logger.debug(f"Container HTTP endpoint {url_host} is available (status: {response.status_code})")
                                return True
                    except Exception as e:
                        logger.debug(f"Failed to check via host.docker.internal: {e}, trying original URL")
                        # Fall through to try original URL
            
            async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
                # Try to access the root endpoint
                # Code-server typically responds with 200 or redirects
                response = await client.get(url, allow_redirects=True)
                # Accept 200, 301, 302, 307, 308 as valid responses
                # (code-server might redirect or return 200)
                if response.status_code in [200, 301, 302, 307, 308]:
                    logger.debug(f"Container HTTP endpoint {url} is available (status: {response.status_code})")
                    return True
                else:
                    logger.debug(f"Container HTTP endpoint {url} returned status {response.status_code}")
                    return False
        except httpx.TimeoutException:
            logger.debug(f"Container HTTP endpoint {url} timeout after {timeout}s")
            return False
        except httpx.ConnectError:
            logger.debug(f"Container HTTP endpoint {url} connection error")
            return False
        except Exception as e:
            logger.debug(f"Container HTTP endpoint {url} check failed: {e}")
            return False
    
    async def remove_container(self, container_id: str) -> bool:
        """Remove a container"""
        token = await self._get_auth_token()
        headers = self._get_headers()
        if token:
            headers["Authorization"] = f"Bearer {token}"
        
        url = f"{self.api_url}/endpoints/{self.endpoint_id}/docker/containers/{container_id}?force=true"
        
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.delete(url, headers=headers)
                return response.status_code == 204
        except Exception as e:
            logger.error(f"Error removing container: {e}")
            return False
