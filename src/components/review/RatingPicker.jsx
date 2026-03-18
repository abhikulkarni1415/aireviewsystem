import { Star } from "lucide-react";

function RatingPicker({ rating, onChange }) {
  return (
    <div className="rating-picker">
      {[1, 2, 3, 4, 5].map((value) => (
        <button
          type="button"
          key={value}
          className={value <= rating ? "rating-chip active" : "rating-chip"}
          onClick={() => onChange(value)}
        >
          <Star size={16} />
          {value}
        </button>
      ))}
    </div>
  );
}

export default RatingPicker;
