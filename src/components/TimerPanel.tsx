import React, { useEffect, useMemo, useState } from 'react';
import { useCompetition } from '../contexts/CompetitionContext';
import { CANCEL_AUTO_START_WINDOW_SECONDS } from '../utils/constants';
import {
  formatDuration,
  getElapsedSeconds,
  getFinalBellSeconds,
  getGroupNumbers,
  getNextTarget,
  getTimerPhase,
  getTimingSeconds,
  getWarningBellSeconds,
  INITIAL_TIMER_STATE,
  isOverFinalBell,
  isTimerPaused,
  isTimingComplete,
  resolveTimerGroup,
  TimerPhase
} from '../utils/timing';
import { formatGroup } from '../utils/formatters';
import ConfirmModal from './ConfirmModal';
import './TimerPanel.css';

const PHASE_LABELS: Record<TimerPhase, string> = {
  idle: '待機中',
  running: '計測中',
  soon: 'まもなく予鈴',
  warning: '予鈴',
  finalSoon: 'まもなく本鈴',
  over: '本鈴'
};

// 円形メーターの寸法（viewBox 200×200 の中心に置く）
const GAUGE_RADIUS = 86;
const GAUGE_CIRCUMFERENCE = 2 * Math.PI * GAUGE_RADIUS;

/** メーター上の角度（上が0度、時計回り）にある点 */
const pointOnCircle = (degrees: number, radius: number) => {
  const radians = ((degrees - 90) * Math.PI) / 180;
  return { x: 100 + radius * Math.cos(radians), y: 100 + radius * Math.sin(radians) };
};

/**
 * 記録入力画面の右に置く計時パネル。
 *
 * 実際のベルは係の人が鳴らすので、ここでは音を出さず「まもなく予鈴」「予鈴」「本鈴」を
 * 色と文字で知らせるだけにしている。
 */
const TimerPanel: React.FC = () => {
  const {
    state,
    startTimer,
    stopTimer,
    pauseTimer,
    resumeTimer,
    cancelTimerStart,
    selectTimerTarget,
    resetTiming
  } = useCompetition();
  const competition = state.competition;
  const timer = competition?.timer ?? INITIAL_TIMER_STATE;
  // 一時停止中も「計測中の組がある」状態に含める（組の選び替えやリセットはできない）
  const running = timer.startedAt !== null;
  const paused = isTimerPaused(timer);
  const [confirmingReset, setConfirmingReset] = useState(false);

  // 表示の更新用。経過時間そのものは保存した開始時刻から毎回計算する
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running || paused) return;
    // 一時停止中は now が止めた時点のまま古くなっている。再開直後にそれで計算すると
    // 最初の更新まで 0:00 や「スタートを取り消す」がちらつくので、すぐ今の時刻にする
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running, paused]);

  const groupNumbers = useMemo(
    () => getGroupNumbers(competition?.participants ?? []),
    [competition?.participants]
  );

  if (!competition) return null;

  const isFinished = competition.status === 'finished';
  const finalBellSeconds = getFinalBellSeconds(competition);
  const warningBellSeconds = getWarningBellSeconds(finalBellSeconds);
  const complete = isTimingComplete(timer, competition.roundsCount);
  const groupTimings = competition.groupTimings ?? [];
  // 待機中に組分けを変えて選んでいた組が無くなっても、実際に計る組を見せる
  const targetGroup = running ? timer.group : resolveTimerGroup(timer.group, groupNumbers);

  // 開始直後や再開直後は now が開始時刻より古いことがあるが、0で止まる
  const elapsedSeconds = getElapsedSeconds(timer, now);
  const phase = getTimerPhase(elapsedSeconds, finalBellSeconds);
  const overSeconds = elapsedSeconds !== null ? elapsedSeconds - finalBellSeconds : 0;

  // 60秒は止めていた時間を除いた経過で数える（再開で開始時刻をずらすため）。実際に引いていた時間なので、それでよい
  const canCancelStart =
    running &&
    !paused &&
    timer.autoStarted &&
    timer.startedAt !== null &&
    now - timer.startedAt < CANCEL_AUTO_START_WINDOW_SECONDS * 1000;

  const isLastGroup =
    getNextTarget(timer.roundNumber, targetGroup, groupNumbers, competition.roundsCount) === null;

  const progress = elapsedSeconds !== null ? Math.min(elapsedSeconds / finalBellSeconds, 1) : 0;
  const warningAngle = (warningBellSeconds / finalBellSeconds) * 360;
  const warningTickInner = pointOnCircle(warningAngle, GAUGE_RADIUS - 14);
  const warningTickOuter = pointOnCircle(warningAngle, GAUGE_RADIUS + 14);

  const roundOptions = Array.from({ length: competition.roundsCount }, (_, i) => i + 1);

  return (
    <aside className={`timer-panel phase-${phase}${paused ? ' is-paused' : ''}`} aria-label="計時">
      <div className="timer-target">
        {complete ? '全組の計測が終わりました' : `${timer.roundNumber}立目 ${formatGroup(targetGroup)}`}
      </div>

      <div className="timer-gauge">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <circle className="timer-gauge-track" cx="100" cy="100" r={GAUGE_RADIUS} />
          <circle
            className="timer-gauge-progress"
            cx="100"
            cy="100"
            r={GAUGE_RADIUS}
            strokeDasharray={GAUGE_CIRCUMFERENCE}
            strokeDashoffset={GAUGE_CIRCUMFERENCE * (1 - progress)}
            transform="rotate(-90 100 100)"
          />
          <line
            className="timer-gauge-tick warning"
            x1={warningTickInner.x}
            y1={warningTickInner.y}
            x2={warningTickOuter.x}
            y2={warningTickOuter.y}
          />
          <line className="timer-gauge-tick final" x1="100" y1={100 - GAUGE_RADIUS - 14} x2="100" y2={100 - GAUGE_RADIUS + 14} />
        </svg>
        <div className="timer-gauge-center">
          <div className="timer-display" role="timer">
            {formatDuration(elapsedSeconds ?? 0)}
          </div>
          <div className="timer-phase">{paused ? '一時停止中' : PHASE_LABELS[phase]}</div>
          {phase === 'over' && (
            <div className="timer-over">超過 +{formatDuration(overSeconds)}</div>
          )}
        </div>
      </div>

      <div className="timer-bells">
        <span className="bell warning">予鈴 {formatDuration(warningBellSeconds)}</span>
        <span className="bell final">本鈴 {formatDuration(finalBellSeconds)}</span>
      </div>

      {!isFinished && (
        <div className="timer-controls">
          {!running && !complete && (
            <button type="button" className="timer-btn start" onClick={startTimer}>
              スタート
            </button>
          )}
          {paused && (
            <>
              <button type="button" className="timer-btn resume" onClick={resumeTimer}>
                再開
              </button>
              <p className="timer-hint">止めていた時間は所要時間に含めません</p>
            </>
          )}
          {running && !paused && (
            <>
              <button type="button" className="timer-btn stop" onClick={stopTimer}>
                ストップ
              </button>
              {/* 最後の組は次が無いので、自動スタートの案内は出さない */}
              {!isLastGroup && (
                <p className="timer-hint">ストップを押すと次のグループの計時が自動的に開始します</p>
              )}
              {canCancelStart && (
                <button type="button" className="timer-btn cancel" onClick={cancelTimerStart}>
                  スタートを取り消す
                </button>
              )}
              {/* 的の掛け替えなどで会場の時計を止めたとき用。ストップと押し違えないよう控えめにし、
                  ストップの次によく押す「スタートを取り消す」の位置を変えないよう一番下に置く */}
              <button type="button" className="timer-btn pause" onClick={pauseTimer}>
                一時停止
              </button>
            </>
          )}

          {!running && (
            <div className="timer-target-select">
              <span>次に計る組:</span>
              <select
                aria-label="立目"
                value={complete ? '' : timer.roundNumber}
                onChange={(e) => selectTimerTarget(Number(e.target.value), complete ? groupNumbers[0] : targetGroup)}
              >
                {complete && <option value="" disabled>選択</option>}
                {roundOptions.map(round => (
                  <option key={round} value={round}>{round}立目</option>
                ))}
              </select>
              <select
                aria-label="グループ"
                value={complete ? '' : targetGroup}
                disabled={complete}
                onChange={(e) => selectTimerTarget(timer.roundNumber, Number(e.target.value))}
              >
                {complete && <option value="" disabled>-</option>}
                {groupNumbers.map(group => (
                  <option key={group} value={group}>{formatGroup(group)}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      <div className="timer-records">
        <h4>計測記録</h4>
        {groupTimings.length === 0 ? (
          <p className="timer-records-empty">まだありません</p>
        ) : (
          <table>
            <tbody>
              {groupTimings.map(timing => {
                const seconds = getTimingSeconds(timing);
                return (
                  <tr key={`${timing.roundNumber}-${timing.group}`}>
                    <td>{timing.roundNumber}立目</td>
                    <td>{formatGroup(timing.group)}</td>
                    <td className={isOverFinalBell(seconds, finalBellSeconds) ? 'over' : ''}>
                      {formatDuration(seconds)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {/* 本番前のテスト計測を消すため。計測中は止めてから消してもらう */}
        {/* 記録が無くても、テストで立目や組を選び替えただけのときは初期の位置に戻せるようにする */}
        {!isFinished && !running && (groupTimings.length > 0 || timer.roundNumber !== 1 || targetGroup !== groupNumbers[0]) && (
          <button type="button" className="timer-reset-btn" onClick={() => setConfirmingReset(true)}>
            計測記録をリセット
          </button>
        )}
      </div>

      <ConfirmModal
        isOpen={confirmingReset}
        title="計測記録をリセットしますか？"
        message={'・すべての計測記録が消えます\n・時計は1立目の最初のグループの待機に戻ります\n・的中の記録や参加者はそのまま残ります\n\n※消した計測記録は元に戻せません'}
        confirmLabel="リセットする"
        danger
        onConfirm={() => {
          resetTiming();
          setConfirmingReset(false);
        }}
        onCancel={() => setConfirmingReset(false)}
      />
    </aside>
  );
};

export default TimerPanel;
