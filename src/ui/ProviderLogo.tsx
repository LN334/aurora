import netease from "../assets/providers/netease.png";
import qq from "../assets/providers/qq.png";
import kugou from "../assets/providers/kugou.png";
import qishui from "../assets/providers/qishui.png";
import bilibili from "../assets/providers/bilibili.png";
import { SOURCE_LABEL, type SourceId } from "../features/library/model";

/**
 * 平台标识用各家 App 图标本身。
 *
 * 图标在 assets/providers 下。除 B 站（官方 512 图标自带粉色底，角上那枚 WEB 角标已抹掉）
 * 外都是抠掉底色只留图形的，所以深色底上不用再垫色块。
 * 本机没有品牌图标，来源栏里不画。
 */
const LOGO: Partial<Record<SourceId, string>> = { netease, qq, kugou, qishui, bilibili };

/** 单个平台的图标地址；给封面角标这类不走列表的场景用。 */
export function providerLogo(id: string): string | undefined {
  return LOGO[id as SourceId];
}

/** 平台标识卡片：图标 + 平台名，浅底圆角一块，用在列表行与详情页。 */
export function ProviderTag({ id, size = 13 }: { id: string; size?: number }) {
  const logo = providerLogo(id);
  const label = SOURCE_LABEL[id as SourceId];
  if (!logo || !label) return null;
  return (
    <span className="src-card">
      <img src={logo} width={size} height={size} alt="" draggable={false} />
      {label}
    </span>
  );
}

export function ProviderTags({ ids }: { ids?: string[] }) {
  const list = (ids ?? []).filter((id) => LOGO[id as SourceId]);
  if (list.length === 0) return null;
  return (
    <span className="src-cards">
      {list.map((id) => (
        <ProviderTag key={id} id={id} />
      ))}
    </span>
  );
}

export function ProviderLogos({ ids, size = 13 }: { ids?: string[]; size?: number }) {
  const list = (ids ?? []).filter((id) => LOGO[id as SourceId]);
  if (list.length === 0) return null;
  return (
    <span className="prov-logos">
      {list.map((id) => (
        <img
          key={id}
          className="prov-logo"
          src={LOGO[id as SourceId]}
          width={size}
          height={size}
          alt={SOURCE_LABEL[id as SourceId] ?? id}
          title={SOURCE_LABEL[id as SourceId] ?? id}
          draggable={false}
        />
      ))}
    </span>
  );
}
