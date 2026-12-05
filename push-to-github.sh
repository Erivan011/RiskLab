#!/bin/bash
# Quick GitHub push script for RixLab
# Usage: ./push-to-github.sh <your_github_token>
# Or: export GITHUB_TOKEN=seu_token && ./push-to-github.sh

set -e

TOKEN="${1:-$GITHUB_TOKEN}"

if [ -z "$TOKEN" ]; then
    echo "ERRO: Preciso do GITHUB_TOKEN"
    echo "Opções:"
    echo "  1. ./push-to-github.sh seu_token"
    echo "  2. export GITHUB_TOKEN=seu_token"
    echo "  3. gh auth login (interativo)"
    exit 1
fi

echo "Autenticando no GitHub..."
echo "$TOKEN" | gh auth login --with-token

echo "Executando push..."
cd /root/RixLab
git push origin main

echo "✓ Push concluído!"