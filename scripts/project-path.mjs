/**
 * Where the Godot game project lives.
 *
 * The game is built in the Twisted Tempo project folder:
 *   C:/Users/hapha/Documents/twisted-temp   (path.join(os.homedir(), 'Documents', 'twisted-temp'))
 *
 * Set the environment variable TWISTED_TEMPO_HOME to use a different folder
 * (for example a copy on another computer). pipeline/build_assets.py and
 * pipeline/fetch_cc0.py use the same variable and the same default.
 */
import os from 'node:os';
import path from 'node:path';

export function godotProjectPath() {
  if (process.env.TWISTED_TEMPO_HOME) return process.env.TWISTED_TEMPO_HOME;
  return path.join(os.homedir(), 'Documents', 'twisted-temp');
}
