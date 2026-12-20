import { ICONS, LOGO, ART_LOGIN, ART_HERO, ART_EMPTY } from "./assets.js";

export function Icon({ name, extra = "" }) {
  return <svg className={`ic ${extra}`.trim()} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] || "" }} />;
}
// Nouveau logo PrintFlow (public/logo/)
export const BrandMark = () => <span className="brand-mark has-logo"><img src="/logo/logo_printflow_icon.png" alt="PrintFlow" /></span>;
export const LoginArt = () => <div className="login-visual" dangerouslySetInnerHTML={{ __html: ART_LOGIN }} />;
const heroInner = ART_HERO.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
export const HeroArt = () => <svg className="hero-art" viewBox="0 0 360 220" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" dangerouslySetInnerHTML={{ __html: heroInner }} />;
export const EmptyArt = () => <span className="empty-art" dangerouslySetInnerHTML={{ __html: ART_EMPTY }} />;
