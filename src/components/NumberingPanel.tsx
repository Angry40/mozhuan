import type { Chapter, NumberingAnomaly, NumberingReport } from '../core/types';

const KIND_LABELS: Record<NumberingAnomaly['kind'], string> = {
  duplicate: '重复',
  regress: '倒退',
  gap: '跳号',
  missing: '缺号',
  'unit-mismatch': '单位不一致',
  'volume-duplicate': '卷号重复',
  'volume-regress': '卷号倒退',
};

function anomalyDetail(anomaly: NumberingAnomaly): string {
  if (anomaly.kind === 'missing') return `建议第 ${anomaly.expected} ${anomaly.unit}`;
  if (anomaly.kind === 'unit-mismatch') return `本章用「${anomaly.unit}」`;
  const actual = anomaly.actual === null ? '—' : String(anomaly.actual);
  const expected = anomaly.expected === null ? '—' : String(anomaly.expected);
  return `现 ${anomaly.unit}${actual} · 建议 ${anomaly.unit}${expected}`;
}

/**
 * 章号审校面板。
 *
 * 只展示体检结果与建议，所有修正都以「覆盖」的形式落到 `chapterOverrides`，
 * 不触碰源文件，随时可以整体撤销。已从导出中排除的章节会标注出来，且不参与
 * 重排计数，避免「删了一章、全书都变号」的错觉。
 */
export function NumberingPanel({
  report,
  chapters,
  excludedIds,
  onLocate,
  onApply,
  onApplyAll,
  onShiftFromFirst,
  onClear,
  hasOverrides,
}: {
  report: NumberingReport;
  chapters: Chapter[];
  excludedIds: Set<number>;
  onLocate: (chapterId: number) => void;
  onApply: (chapterId: number, number: number) => void;
  onApplyAll: () => void;
  onShiftFromFirst: () => void;
  onClear: () => void;
  hasOverrides: boolean;
}) {
  const { anomalies } = report;
  if (chapters.length === 0) return null;
  if (anomalies.length === 0 && !hasOverrides) return null;

  const counts = new Map<NumberingAnomaly['kind'], number>();
  for (const anomaly of anomalies) {
    counts.set(anomaly.kind, (counts.get(anomaly.kind) ?? 0) + 1);
  }
  const summary = [...counts.entries()]
    .map(([kind, count]) => `${KIND_LABELS[kind]} ${count}`)
    .join(' · ');

  return (
    <section className="numbering-panel" data-testid="numbering-panel">
      <div className="numbering-head">
        <span className="numbering-mark" aria-hidden="true">
          №
        </span>
        <div className="numbering-copy">
          <strong>
            {anomalies.length > 0 ? `章号审校 · 检测到 ${anomalies.length} 处异常` : '章号审校'}
          </strong>
          <p>
            {summary ? `${summary}。` : '当前章号连续。'}
            按「{report.scope === 'volume' ? '每卷重置' : '全书连续'}」计数，共 {report.countable} 章
            {report.volumeCount > 0 ? `、${report.volumeCount} 卷` : ''}。修正只影响导出，不会改动源文件。
          </p>
        </div>
      </div>

      {anomalies.length > 0 ? (
        <ul className="numbering-list" aria-label="章号异常">
          {anomalies.slice(0, 20).map((anomaly) => {
            const chapter = chapters.find((item) => item.id === anomaly.chapterId);
            const excluded = excludedIds.has(anomaly.chapterId);
            return (
              <li
                className={`numbering-row${excluded ? ' is-excluded' : ''}`}
                key={`${anomaly.chapterId}-${anomaly.kind}`}
                data-testid={`numbering-${anomaly.chapterId}`}
              >
                <span className="numbering-index">
                  {String(anomaly.index + 1).padStart(2, '0')}
                </span>
                <span className="numbering-label" title={anomaly.label}>
                  {anomaly.label}
                </span>
                <span className="numbering-kind">{KIND_LABELS[anomaly.kind]}</span>
                <span className="numbering-detail">{anomalyDetail(anomaly)}</span>
                <span className="numbering-actions">
                  <button type="button" onClick={() => onLocate(anomaly.chapterId)}>
                    定位
                  </button>
                  {chapter && anomaly.expected !== null ? (
                    <button
                      type="button"
                      onClick={() => onApply(anomaly.chapterId, anomaly.expected!)}
                      data-testid={`numbering-apply-${anomaly.chapterId}`}
                    >
                      采用
                    </button>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}

      {anomalies.length > 20 ? (
        <p className="numbering-more">仅显示前 20 条，其余同样可以一键重排。</p>
      ) : null}

      <div className="numbering-actions-bar">
        <button type="button" onClick={onApplyAll} data-testid="numbering-reflow-all">
          全书重排
        </button>
        {anomalies.length > 0 ? (
          <button type="button" onClick={onShiftFromFirst} data-testid="numbering-shift">
            从第一个异常起顺延
          </button>
        ) : null}
        {hasOverrides ? (
          <button type="button" className="numbering-clear" onClick={onClear} data-testid="numbering-clear">
            清除全部编号修改
          </button>
        ) : null}
      </div>
    </section>
  );
}
