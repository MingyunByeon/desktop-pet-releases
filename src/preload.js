'use strict';

/**
 * preload.js — contextIsolation: true, nodeIntegration: false, sandbox: true 환경에서
 * popup.html / pet.html 이 쓸 수 있는 안전한 IPC 브리지만 노출한다.
 */

const { contextBridge, ipcRenderer } = require('electron');

const api = {
  // ---- 공통 상태 ----
  getState: () => ipcRenderer.invoke('app:get-state'),

  // ---- 프로젝트 / 듀엣 ----
  showChat: (chat) => ipcRenderer.invoke('chat:show', chat),

  // ---- 펫을 누르면 펼쳐지는 단추(fan.html) ----
  fanPick: (id) => ipcRenderer.send('fan:pick', id),
  fanClose: () => ipcRenderer.send('fan:close'),
  onFan: (callback) => ipcRenderer.on('fan:event', (_event, message) => callback(message)),

  // ---- 일정 · 시트 (''이면 대화 화면으로) ----
  showPanel: (name) => ipcRenderer.invoke('panel:show', name),
  escape: () => ipcRenderer.send('escape'),
  addTodo: (text, day) => ipcRenderer.invoke('todo:add', text, day),
  connectSocrates: (home) => ipcRenderer.invoke('socrates:connect', home),
  openSheet: (id) => ipcRenderer.send('sheet:open', id),

  // ---- 일정 알림(bubble.html) ----
  onAlerts: (callback) => ipcRenderer.on('alerts:show', (_event, list) => callback(list)),
  alertOpen: (id) => ipcRenderer.send('alerts:open', id),
  alertClose: (id) => ipcRenderer.send('alerts:close', id),

  // ---- 글꼴 ----
  listFonts: () => ipcRenderer.invoke('fonts:list'),
  setFont: (payload) => ipcRenderer.invoke('fonts:set', payload),

  // ---- 팝업 ----
  openMenu: () => ipcRenderer.invoke('menu:open'),
  hidePopup: () => ipcRenderer.invoke('popup:hide'),

  // ---- 캐릭터 ----
  getCharacter: () => ipcRenderer.invoke('character:get'),

  // ---- 캐릭터 창(pet.html) 이벤트 ----
  petClick: () => ipcRenderer.send('pet:click'),
  petDragStart: () => ipcRenderer.send('pet:drag-start'),
  petDragStep: (dx, dy) => ipcRenderer.send('pet:drag-step', { dx, dy }),
  petStroke: () => ipcRenderer.send('pet:stroke'),
  petHover: () => ipcRenderer.send('pet:hover'),
  petDrop: () => ipcRenderer.send('pet:drop'),
  petContextMenu: () => ipcRenderer.send('pet:context-menu'),

  // ---- main → renderer 이벤트 구독 ----
  onStateChanged: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('state:changed', listener);
    return () => ipcRenderer.removeListener('state:changed', listener);
  },
  onError: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, message) => callback(String(message));
    ipcRenderer.on('app:error', listener);
    return () => ipcRenderer.removeListener('app:error', listener);
  },
  onNote: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, message) => callback(String(message));
    ipcRenderer.on('app:note', listener);
    return () => ipcRenderer.removeListener('app:note', listener);
  },
  onPetEvent: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('pet:event', listener);
    return () => ipcRenderer.removeListener('pet:event', listener);
  },
  onCharacterChanged: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, character) => callback(character);
    ipcRenderer.on('character:changed', listener);
    return () => ipcRenderer.removeListener('character:changed', listener);
  },
};

contextBridge.exposeInMainWorld('claudePet', api);
