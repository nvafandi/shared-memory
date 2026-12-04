#!/bin/bash
# Run this ON THE VPS to generate a passphraseless SSH key
# and save to ~/ssh_key_for_github.txt for easy copying

set -euo pipefail

KEY_PATH="$HOME/.ssh/id_ed25519_github"
OUTPUT_FILE="$HOME/ssh_key_for_github.txt"

echo "Generating SSH key for GitHub Actions (no passphrase)..."
echo "Key path: $KEY_PATH"
echo "Output:   $OUTPUT_FILE"
echo ""

# Generate key without passphrase
ssh-keygen -t ed25519 -C "nurvan.afandi@gmail.com" -f "$KEY_PATH" -N ""

echo ""
echo "=== PUBLIC KEY (add to VPS authorized_keys if needed) ==="
cat "${KEY_PATH}.pub"

echo ""
echo "=== PRIVATE KEY (copy to GitHub Secrets → VPS_SSH_KEY) ==="
cat "$KEY_PATH"

# Save to txt file for easy copying
cat > "$OUTPUT_FILE" <<EOF
=== GITHUB SECRETS CONFIGURATION ===

Repository: https://github.com/nvafandi/shared-memory/settings/secrets/actions

Add these secrets:

1. VPS_SSH_KEY
$(cat "$KEY_PATH")

2. VPS_HOST = 103.155.224.225
3. VPS_USER = nurvan
4. VPS_PORT = 26421

=== PUBLIC KEY (for reference) ===
$(cat "${KEY_PATH}.pub")
EOF

echo ""
echo "✅ Saved to: $OUTPUT_FILE"
echo ""
echo "To copy the private key:"
echo "  cat $OUTPUT_FILE"
echo ""
echo "Or view just the key:"
echo "  cat $KEY_PATH"