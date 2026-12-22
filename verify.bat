@echo off
"%~dp0.venv\Scripts\python.exe" "%~dp0verify.py" %*
exit /b %errorlevel%
