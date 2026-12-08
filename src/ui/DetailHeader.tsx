import type { ReactNode } from "react";

/**
 * 详情页共用头：一张大图、一个标题、一行事实、一排规模、一排动作、两行简介。
 *
 * 四页（歌曲/专辑/艺人/歌单）共用一套排布——详情页之间的差别在数据，不在版式。
 * 眉标写成「EN // 中文」：英文给形状，中文给意思；标题与作者之间不画线，
 * 页头这么宽，任何一条横线都会被拉成一根平平的分隔，读者先看见线、后看见字。
 */
export function DetailHeader({
  art,
  round = false,
  en,
  kicker,
  title,
  meta,
  stats,
  actions,
  brief,
}: {
  art: ReactNode;
  round?: boolean;
  en: string;
  kicker: string;
  title: string;
  meta?: ReactNode;
  stats?: { value: ReactNode; label: string; highlight?: boolean }[];
  actions?: ReactNode;
  brief?: ReactNode;
}) {
  return (
    <header className="dp">
      <div className={"dp-art" + (round ? " dp-art--round" : "")}>{art}</div>
      <div className="dp-body">
        <span className="dp-k">
          <b>{en}</b>
          <i aria-hidden="true">//</i>
          {kicker}
        </span>
        <h1 className="dp-t">{title}</h1>
        {meta ? <div className="dp-m">{meta}</div> : null}
        {stats && stats.length > 0 ? (
          <div className="dp-stats">
            {stats.map((stat) => (
              <div className={"st" + (stat.highlight ? " st--hi" : "")} key={stat.label}>
                <span>{stat.label}</span>
                <b>{stat.value}</b>
              </div>
            ))}
          </div>
        ) : null}
        {actions ? <div className="dp-acts">{actions}</div> : null}
        {brief ? <p className="dp-brief">{brief}</p> : null}
      </div>
    </header>
  );
}
