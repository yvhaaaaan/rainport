@echo off
setlocal
cd /d "%~dp0"
set "RAINPORT_LEDGER=evm"
set "RAINPORT_RPC_URL="
if not defined RAINPORT_PROOF_BACKUP set "RAINPORT_PROOF_BACKUP=%LOCALAPPDATA%\Rainport\replay-backup"
call start.cmd
