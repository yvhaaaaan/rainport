@echo off
setlocal
cd /d "%~dp0"
set "RAINPORT_LEDGER=evm"
set "RAINPORT_RPC_URL="
set "PORT=8790"
set "RPC_PORT=8547"
set "RAINPORT_DATA=%~dp0.evm-classroom"
if not defined RAINPORT_PROOF_BACKUP set "RAINPORT_PROOF_BACKUP=%LOCALAPPDATA%\Rainport\replay-backup"
call start.cmd
