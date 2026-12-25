@echo off
setlocal
title X2 Ultra - Keep this window open during your presentation
node "%~dp0server.cjs" --tunnel --open
if errorlevel 1 pause
