use tauri::image::Image;

#[derive(Clone, Copy)]
struct Rgba(u8, u8, u8, u8);

struct PixelCanvas {
    w: usize,
    h: usize,
    data: Vec<u8>,
}

impl PixelCanvas {
    fn new(w: usize, h: usize) -> Self {
        Self {
            w,
            h,
            data: vec![0; w * h * 4],
        }
    }

    fn blend_pixel(&mut self, x: i32, y: i32, color: Rgba, alpha_scale: f64) {
        if x < 0 || y < 0 || x >= self.w as i32 || y >= self.h as i32 {
            return;
        }
        let sa = (color.3 as f64 / 255.0) * alpha_scale.clamp(0.0, 1.0);
        if sa <= 0.0 {
            return;
        }
        let idx = (y as usize * self.w + x as usize) * 4;
        let da = self.data[idx + 3] as f64 / 255.0;
        let out_a = sa + da * (1.0 - sa);
        if out_a <= 0.0 {
            return;
        }
        self.data[idx] = ((color.0 as f64 * sa + self.data[idx] as f64 * da * (1.0 - sa)) / out_a).round() as u8;
        self.data[idx + 1] = ((color.1 as f64 * sa + self.data[idx + 1] as f64 * da * (1.0 - sa)) / out_a).round() as u8;
        self.data[idx + 2] = ((color.2 as f64 * sa + self.data[idx + 2] as f64 * da * (1.0 - sa)) / out_a).round() as u8;
        self.data[idx + 3] = (out_a * 255.0).round() as u8;
    }

    fn fill_round_rect(&mut self, x: f64, y: f64, w: f64, h: f64, r: f64, color: Rgba) {
        let rad = r.min(w / 2.0).min(h / 2.0);
        let x0 = (x - 1.0).floor().max(0.0) as i32;
        let y0 = (y - 1.0).floor().max(0.0) as i32;
        let x1 = (x + w + 1.0).ceil().min((self.w - 1) as f64) as i32;
        let y1 = (y + h + 1.0).ceil().min((self.h - 1) as f64) as i32;
        for py in y0..=y1 {
            for px in x0..=x1 {
                let cx = (px as f64 + 0.5).clamp(x + rad, x + w - rad);
                let cy = (py as f64 + 0.5).clamp(y + rad, y + h - rad);
                let d = (px as f64 + 0.5 - cx).hypot(py as f64 + 0.5 - cy) - rad;
                if d < 0.7 {
                    self.blend_pixel(px, py, color, (0.7 - d).clamp(0.0, 1.0));
                }
            }
        }
    }

    fn stroke_round_rect(&mut self, x: f64, y: f64, w: f64, h: f64, r: f64, stroke_w: f64, color: Rgba) {
        let rad = r.min(w / 2.0).min(h / 2.0);
        let half = stroke_w / 2.0;
        let x0 = (x - stroke_w).floor().max(0.0) as i32;
        let y0 = (y - stroke_w).floor().max(0.0) as i32;
        let x1 = (x + w + stroke_w).ceil().min((self.w - 1) as f64) as i32;
        let y1 = (y + h + stroke_w).ceil().min((self.h - 1) as f64) as i32;
        for py in y0..=y1 {
            for px in x0..=x1 {
                let cx = (px as f64 + 0.5).clamp(x + rad, x + w - rad);
                let cy = (py as f64 + 0.5).clamp(y + rad, y + h - rad);
                let d = ((px as f64 + 0.5 - cx).hypot(py as f64 + 0.5 - cy) - rad).abs() - half;
                if d < 0.7 {
                    self.blend_pixel(px, py, color, (0.7 - d).clamp(0.0, 1.0));
                }
            }
        }
    }

    fn draw_arc(&mut self, cx: f64, cy: f64, radius: f64, stroke_w: f64, start_deg: f64, end_deg: f64, color: Rgba) {
        let half = stroke_w / 2.0;
        let span = end_deg - start_deg;
        if span <= 0.0 {
            return;
        }
        for py in 0..self.h as i32 {
            for px in 0..self.w as i32 {
                let dx = px as f64 + 0.5 - cx;
                let dy = py as f64 + 0.5 - cy;
                let dist = dx.hypot(dy);
                let radial = (dist - radius).abs() - half;
                if radial >= 0.8 {
                    continue;
                }
                let mut deg = dx.atan2(-dy) * 180.0 / std::f64::consts::PI;
                if deg < 0.0 {
                    deg += 360.0;
                }
                let mut rel = deg - start_deg;
                if rel < 0.0 {
                    rel += 360.0;
                }
                if rel <= span || span >= 359.9 {
                    let cov = (0.8 - radial).clamp(0.0, 1.0);
                    self.blend_pixel(px, py, color, cov);
                }
            }
        }
    }
}

fn band_color(used_percent: Option<f64>, warn: f64, crit: f64) -> Rgba {
    match used_percent {
        None => Rgba(156, 163, 175, 255),
        Some(u) if u >= crit => Rgba(239, 68, 68, 255),
        Some(u) if u >= warn => Rgba(245, 158, 11, 255),
        Some(_) => Rgba(52, 199, 89, 255),
    }
}

pub fn render_tray_icon(
    style: &str,
    icon_mode: &str,
    meter_mode: &str,
    used_percent: Option<f64>,
    short_used: Option<f64>,
    long_used: Option<f64>,
    warn_threshold: f64,
    crit_threshold: f64,
    dark_taskbar: bool,
) -> Image<'static> {
    let mut c = PixelCanvas::new(32, 32);
    let fg = if dark_taskbar {
        Rgba(244, 245, 247, 255)
    } else {
        Rgba(24, 26, 32, 255)
    };
    let track = if dark_taskbar {
        Rgba(255, 255, 255, 58)
    } else {
        Rgba(0, 0, 0, 46)
    };

    let shown = |u: Option<f64>| -> f64 {
        let raw = u.unwrap_or(0.0).clamp(0.0, 100.0);
        if meter_mode == "used" {
            raw
        } else {
            100.0 - raw
        }
    };

    let main_pct = shown(used_percent);
    let accent = band_color(used_percent, warn_threshold, crit_threshold);

    if icon_mode == "logo" {
        c.stroke_round_rect(4.0, 4.0, 24.0, 24.0, 6.0, 2.5, fg);
        c.draw_arc(16.0, 16.0, 6.5, 3.0, 0.0, (main_pct / 100.0) * 360.0, accent);
        return Image::new_owned(c.data, 32, 32);
    }

    match style {
        "ring" => {
            c.draw_arc(16.0, 16.0, 11.0, 4.2, 0.0, 360.0, track);
            c.draw_arc(16.0, 16.0, 11.0, 4.2, 0.0, (main_pct / 100.0) * 360.0, accent);
        }
        "gauge" => {
            c.draw_arc(16.0, 19.0, 11.0, 4.2, 240.0, 480.0, track);
            c.draw_arc(16.0, 19.0, 11.0, 4.2, 240.0, 240.0 + (main_pct / 100.0) * 240.0, accent);
        }
        "battery" => {
            c.stroke_round_rect(3.0, 9.0, 23.0, 14.0, 3.0, 2.0, fg);
            c.fill_round_rect(26.5, 13.0, 2.5, 6.0, 1.0, fg);
            let fill_w = ((main_pct / 100.0) * 18.0).max(if main_pct > 0.0 { 2.0 } else { 0.0 });
            if fill_w > 0.0 {
                c.fill_round_rect(5.5, 11.5, fill_w, 9.0, 1.5, accent);
            }
        }
        "columns" => {
            let bars = 4;
            for i in 0..bars {
                let bx = 4.0 + i as f64 * 6.5;
                let max_h = 8.0 + i as f64 * 4.5;
                let threshold = (i as f64 / bars as f64) * 100.0;
                let col = if main_pct > threshold { accent } else { track };
                c.fill_round_rect(bx, 26.0 - max_h, 4.5, max_h, 1.5, col);
            }
        }
        "segments" => {
            let segs = 5;
            for i in 0..segs {
                let sx = 3.0 + i as f64 * 5.4;
                let threshold = (i as f64 / segs as f64) * 100.0;
                let col = if main_pct > threshold { accent } else { track };
                c.fill_round_rect(sx, 11.0, 4.0, 10.0, 1.5, col);
            }
        }
        "grid" => {
            let filled = ((main_pct / 100.0) * 9.0).round() as usize;
            for idx in 0..9 {
                let row = idx / 3;
                let col_idx = idx % 3;
                let gx = 4.0 + col_idx as f64 * 8.5;
                let gy = 4.0 + row as f64 * 8.5;
                let color = if idx < filled { accent } else { track };
                c.fill_round_rect(gx, gy, 6.5, 6.5, 1.5, color);
            }
        }
        "dualBar" => {
            let s_pct = shown(short_used.or(used_percent));
            let l_pct = shown(long_used.or(used_percent));
            let s_col = band_color(short_used.or(used_percent), warn_threshold, crit_threshold);
            let l_col = band_color(long_used.or(used_percent), warn_threshold, crit_threshold);
            c.fill_round_rect(3.0, 8.0, 26.0, 6.0, 3.0, track);
            c.fill_round_rect(3.0, 8.0, (s_pct / 100.0 * 26.0).max(2.0), 6.0, 3.0, s_col);
            c.fill_round_rect(3.0, 18.0, 26.0, 6.0, 3.0, track);
            c.fill_round_rect(3.0, 18.0, (l_pct / 100.0 * 26.0).max(2.0), 6.0, 3.0, l_col);
        }
        "dual" => {
            let s_pct = shown(short_used.or(used_percent));
            let l_pct = shown(long_used.or(used_percent));
            let s_col = band_color(short_used.or(used_percent), warn_threshold, crit_threshold);
            let l_col = band_color(long_used.or(used_percent), warn_threshold, crit_threshold);
            for i in 0..5 {
                let sx = 3.0 + i as f64 * 5.4;
                let thr = i as f64 * 20.0;
                c.fill_round_rect(sx, 7.0, 4.0, 7.0, 1.2, if s_pct > thr { s_col } else { track });
                c.fill_round_rect(sx, 18.0, 4.0, 7.0, 1.2, if l_pct > thr { l_col } else { track });
            }
        }
        "ticks" => {
            let ticks = 10;
            for i in 0..ticks {
                let angle = -90.0 + (i as f64 / (ticks - 1) as f64) * 180.0;
                let rad = angle.to_radians();
                let x = 16.0 + rad.sin() * 11.0;
                let y = 20.0 - rad.cos() * 11.0;
                let col = if main_pct > (i as f64 / ticks as f64) * 100.0 { accent } else { track };
                c.fill_round_rect(x - 1.5, y - 1.5, 3.0, 3.0, 1.0, col);
            }
        }
        _ => {
            // "bar", "percent", or fallback
            c.fill_round_rect(3.0, 11.0, 26.0, 10.0, 5.0, track);
            let w = (main_pct / 100.0) * 26.0;
            if w > 0.5 {
                c.fill_round_rect(3.0, 11.0, w.max(4.0), 10.0, 5.0, accent);
            }
        }
    }

    Image::new_owned(c.data, 32, 32)
}
