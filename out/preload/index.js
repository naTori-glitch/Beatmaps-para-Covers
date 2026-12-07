"use strict";
const electron = require("electron");
const IPC_CHANNELS = [
  "appInfo",
  "listSongs",
  "importSong",
  "readSongAudio",
  "updateSongAnalysis",
  "updateSong",
  "deleteSong",
  "listBeatmaps",
  "createBeatmap",
  "getBeatmap",
  "saveBeatmap",
  "deleteBeatmap",
  "saveVersion",
  "listVersions",
  "restoreVersion",
  "exportBeatmap",
  "listInstruments"
];
const channel = (name) => `api:${name}`;
const api = Object.fromEntries(
  IPC_CHANNELS.map((name) => [name, (...args) => electron.ipcRenderer.invoke(channel(name), ...args)])
);
electron.contextBridge.exposeInMainWorld("api", api);
