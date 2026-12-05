#!/usr/bin/env python3
"""Quick GitHub token setup and push."""
import os
import subprocess
import sys

def setup_github_token(token: str | None = None):
    """Configure GitHub token for authentication."""
    if not token:
        token = os.environ.get('GITHUB_TOKEN')
    
    if not token:
        print("Configure GITHUB_TOKEN via:")
        print("  1. export GITHUB_TOKEN=seu_token")
        print("  2. hermes config set github.token 'seu_token'")
        print("  3. Verifique se há token em ~/.hermes/.env")
        return False
    
    # Test token
    result = subprocess.run(
        ['curl', '-s', '-o', '/dev/null', '-w', '%{http_code}', 
         f'https://api.github.com/user', 
         '-H', f'Authorization: token {token[:8]}***'],
        capture_output=True, text=True
    )
    
    if result.stdout.startswith('2'):
        print(f"Token válido ✓")
        
        # Configure git credential
        cred = f"https://{token}:x-oauth-basic@github.com"
        subprocess.run(['git', 'credential', 'fill'], input=cred + "\n", capture_output=True)
        
        # Push
        result = subprocess.run(['git', 'push', 'origin', 'main'], 
                             capture_output=True, text=True, cwd='/root/RixLab')
        if result.returncode == 0:
            print("Push OK ✓")
            return True
        else:
            print(f"Push falhou: {result.stderr}")
            return False
    else:
        print(f"Token inválido ou sem permissões")
        return False

if __name__ == "__main__":
    token = sys.argv[1] if len(sys.argv) > 1 else None
    success = setup_github_token(token)
    sys.exit(0 if success else 1)