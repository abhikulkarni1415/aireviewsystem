import logoSrc from "../../Wordonmap.png";

function BrandMark({ className = "", title = "WordOnMap" }) {
  return (
    <span className={className}>
      <img
        src={logoSrc}
        alt={title}
        className="brand-mark"
      />
    </span>
  );
}

export default BrandMark;