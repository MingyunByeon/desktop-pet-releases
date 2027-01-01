'use strict';

/**
 * preload.js — contextIsolation: true, nodeIntegration: false, sandbox: true 환경에서
 * popup.html / pet.html 이 쓸 수 있는 안전한 IPC 브리지만 노출한다.
 */

const { contextBridge, ipcRenderer } = require('electron');

const api = {
  // ---- 공통 상태 ----
  getState: () => ipcRenderer.invoke('app:get-state'),

  // ---- 프로젝트 관리 ----
  addProject: (payload) => ipcRenderer.invoke('projects:add', payload),
  updateProject: (payload) => ipcRenderer.invoke('projects:update', payload),
  removeProject: (id) => ipcRenderer.invoke('projects:remove', { id }),
  selectProject: (id) => ipcRenderer.invoke('projects:select', { id }),

  // ---- 프로젝트 / 듀엣 ----
  showChat: (chat) => ipcRenderer.invoke('chat:show', chat),

  // ---- 펫을 누르면 펼쳐지는 단추(fan.html) ----
  fanPick: (id) => ipcRenderer.send('fan:pick', id),
  fanClose: () => ipcRenderer.send('fan:close'),
  onFan: (callback) => ipcRenderer.on('fan:event', (_event, message) => callback(message)),

  // ---- 드로어 ----
  openDrawer: () => ipcRenderer.invoke('drawer:open'),
  closeDrawer: () => ipcRenderer.invoke('drawer:close'),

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
