import './style.css';
import { Game } from './game.js';

const game = new Game(document.getElementById('app'));
// Handy for debugging from the console.
window.__game = game;
