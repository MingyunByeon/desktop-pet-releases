'use strict';

/**
 * 자동 업데이트. 새 설치 파일은 깃허브의 공개 저장소(package.json 의 build.publish)에서 받는다.
 * 로그인 정보나 비밀 값은 쓰지 않고, 보내는 것도 없다.
 *
 * 쓰는 사람을 방해하지 않게, 받기는 조용히 하고 바꾸기는 다음 때에만 한다.
 *  - 프로그램을 막 켠 뒤 아직 대화창을 열지 않았을 때
 *  - PC 를 쓰지 않고 대화창도 한참 닫혀 있을 때
 *  - 프로그램을 끌 때
 *  - 메뉴에서 직접 고를 때
 */

const FIRST_CHECK_MS = 8 * 1000;
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;
const TRY_INSTALL_EVERY_MS = 30 * 1000;
const MAX_AUTO_TRIES = 2; // 같은 버전을 바꾸다 실패하면 이만큼만 되풀이한다

/**
 * @param {object} o
 * @param {import('electron-updater').AppUpdater} o.autoUpdater
 * @param {() => boolean} o.canRestart  지금 프로그램을 다시 켜도 되는가
 * @param {{ version?: string, count?: number }} o.tries  버전마다 자동으로 바꿔 본 횟수 (설정 파일에 남는다)
 * @param {(tries: object) => void} o.saveTries
 * @param {() => void} o.onChange  메뉴를 새로 그린다
 * @param {(result: 'latest' | 'error' | 'ready', version?: string) => void} o.onManualResult
 */
function createUpdater({ autoUpdater, canRestart, tries = {}, saveTries, onChange, onManualResult }) {
  let state = 'idle'; // idle | checking | downloading | ready
  let version = '';
  let manual = false;
  let installing = false;

  const to = (next) => {
    if (state === next) return;
    state = next;
    onChange();
  };
  const tell = (result) => {
    if (!manual) return;
    manual = false;
    onManualResult(result, version);
  };

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.disableWebInstaller = true;

  autoUpdater.on('update-available', (info) => {
    version = info.version;
    to('downloading');
  });
  autoUpdater.on('update-not-available', () => {
    to('idle');
    tell('latest');
  });
  autoUpdater.on('update-downloaded', (info) => {
    version = info.version;
    to('ready');
    tell('ready');
    tryInstall();
  });
  autoUpdater.on('error', (err) => {
    console.warn('[update]', err && err.message);
    installing = false;
    if (state !== 'ready') to('idle');
    tell('error');
  });

  function check(byUser = false) {
    if (byUser) manual = true;
    if (state === 'ready') return tell('ready');
    if (state !== 'idle') return;
    to('checking');
    // 실패는 'error' 로도 오므로 여기서는 삼킨다
    Promise.resolve(autoUpdater.checkForUpdates()).then((r) => { if (!r && state === 'checking') to('idle'); }, () => { if (state === 'checking') to('idle'); });
  }

  function install() {
    if (state !== 'ready' || installing) return;
    installing = true;
    autoUpdater.quitAndInstall(true, true); // 조용히 설치하고 다시 켠다
  }

  function tryInstall() {
    if (state !== 'ready' || installing || !canRestart()) return;
    const count = tries.version === version ? tries.count || 0 : 0;
    if (count >= MAX_AUTO_TRIES) return;
    tries = { version, count: count + 1 };
    saveTries(tries);
    install();
  }

  const timers = [setTimeout(check, FIRST_CHECK_MS), setInterval(check, CHECK_EVERY_MS), setInterval(tryInstall, TRY_INSTALL_EVERY_MS)];

  return {
    check,
    install,
    tryInstall,
    status: () => ({ state, version }),
    stop: () => timers.forEach((t) => clearTimeout(t)),
  };
}

module.exports = { createUpdater, MAX_AUTO_TRIES };
