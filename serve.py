"""Absolute-path launcher for Claude Code and Codex."""
from motionforge.server import app
if __name__=='__main__':
    app.run(transport='stdio')
