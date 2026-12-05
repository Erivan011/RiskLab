#!/bin/bash
# Script para configurar e fazer push no GitHub
# Precisa do GITHUB_TOKEN como argumento ou exportado em .env

set -e

# Verifica se token está disponível
if [ -z "$GITHUB_TOKEN" ]; then
    if [ -f ~/.hermes/.env ]; then
        source ~/.hermes/.env
    fi
fi

if [ -z "$GITHUB_TOKEN" ]; then
    echo "ERRO: GITHUB_TOKEN não configurado"
    echo "Opções:"
    echo "  1. export GITHUB_TOKEN=seu_token_aqui"
    echo "  2. Adicionar GITHUB_TOKEN=seu_token ao ~/.hermes/.env"
    echo "  3. Executar: hermes config set github.token 'seu_token'"
    exit 1
fi

# Configura git credential helper
echo "https://${GITHUB_TOKEN}:x-oauth-basic@github.com" | git credential fill

# Faz push
cd /root/RixLab
git push origin main