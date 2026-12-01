import orbit from "./assets/brand-orbit.png";

export default function BrandMark({ large = false }: { large?: boolean }) {
  return (
    <img
      className={`brand-mark${large ? " large" : ""}`}
      src={orbit}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}
