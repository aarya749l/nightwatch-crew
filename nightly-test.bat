@echo off
cd /d D:\Hackathon\Nightshift\nightwatch-crew
node dist\index.js --once --reset-checkpoint
echo EXIT CODE: %errorlevel%