package {
    import flash.geom.Point;

    // Compare distances to the stroke's own bounds. A stroke can begin anywhere
    // and travel in either direction, on a phone or across the full stage.
    public class StrokeReader {
        public static function read(points:Array):int {
            var count:int = points.length;
            if (count < 2) return -1;
            var first:Point = points[0], last:Point = points[count - 1];
            var left:Number = first.x, right:Number = left;
            var top:Number = first.y, bottom:Number = top;
            var length:Number = 0, area:Number = 0;
            var tip:Point = first;
            for (var i:int = 1; i < count; i++) {
                var p:Point = points[i], q:Point = points[i - 1];
                length += Point.distance(p, q);
                area += (q.x - first.x) * (p.y - first.y) - (p.x - first.x) * (q.y - first.y);
                left = Math.min(left, p.x);
                right = Math.max(right, p.x);
                top = Math.min(top, p.y);
                if (p.y > bottom) {
                    bottom = p.y;
                    tip = p;
                }
            }

            var w:Number = right - left, h:Number = bottom - top;
            var gap:Number = Point.distance(first, last);
            var dx:Number = last.x - first.x, dy:Number = last.y - first.y;
            if (w < 20 || length > 3 * (w + h)) return -1;
            if (gap >= length * 0.82) {
                if (h < w * 0.36) return 0; // dash
                if (dx * dy < 0 && h > w * 0.4 && h < w * 2.8) return 1; // slash
            }
            if (h < 16 || h > w * 2.35 || w > h * 2.55) return -1;
            if (gap > w * 0.7 && tip.x > left + w * 0.18 && tip.x < right - w * 0.18
                && Math.max(first.y, last.y) < top + h * 0.4
                && length < 1.3 * (Point.distance(first, tip) + Point.distance(tip, last))) return 2;
            // Check the enclosed area as well as closure to reject retraced lines.
            if (count >= 6 && gap < (w + h) * 0.24
                && Math.max(area, -area) > w * h * 1.06 && length < 2.12 * (w + h)) return 3;
            return -1;
        }
    }
}
