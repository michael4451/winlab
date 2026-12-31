// Loads every command module and exposes them as one bundle for the Shell.
import { cmdlets, natives, aliases, format } from './core.js';
import './cmd-files.js';
import './cmd-data.js';
import './cmd-system.js';
import './cmd-native.js';
export const commands = { cmdlets, natives, aliases, format };
