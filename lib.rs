use serde::Serialize;
use std::f64::consts::PI;
use std::fs;
use tauri::Manager;

#[derive(Serialize)]
struct LunarResult {
    lunar_day: i32,
    lunar_month: i32,
    lunar_year: i32,
    is_leap: bool,
    year_can_chi: String,
    month_can_chi: String,
    day_can_chi: String,
    holiday: String,
    jdn: i32,
}

#[derive(Serialize)]
struct SolarResult {
    day: i32,
    month: i32,
    year: i32,
    valid: bool,
}

#[derive(Serialize)]
struct DayInfo {
    solar_day: i32,
    solar_month: i32,
    solar_year: i32,
    lunar_day: i32,
    lunar_month: i32,
    lunar_year: i32,
    is_leap: bool,
    holiday: String,
}

fn int(d: f64) -> i32 {
    d.floor() as i32
}

fn jd_from_date(dd: i32, mm: i32, yy: i32) -> i32 {
    let a = int((14.0 - mm as f64) / 12.0);
    let y = yy + 4800 - a;
    let m = mm + 12 * a - 3;
    dd + int((153.0 * m as f64 + 2.0) / 5.0)
        + 365 * y
        + int(y as f64 / 4.0)
        - int(y as f64 / 100.0)
        + int(y as f64 / 400.0)
        - 32045
}

fn date_from_jd(jd: i32) -> (i32, i32, i32) {
    let a = jd + 32044;
    let b = int((4.0 * a as f64 + 3.0) / 146097.0);
    let c = a - int((b as f64 * 146097.0) / 4.0);
    let d = int((4.0 * c as f64 + 3.0) / 1461.0);
    let e = c - int((1461.0 * d as f64) / 4.0);
    let m = int((5.0 * e as f64 + 2.0) / 153.0);
    let day = e - int((153.0 * m as f64 + 2.0) / 5.0) + 1;
    let month = m + 3 - 12 * int(m as f64 / 10.0);
    let year = b * 100 + d - 4800 + int(m as f64 / 10.0);
    (day, month, year)
}

fn new_moon(k: i32) -> f64 {
    let t = k as f64 / 1236.85;
    let t2 = t * t;
    let t3 = t2 * t;
    let dr = PI / 180.0;
    let mut jd1 = 2415020.75933 + 29.53058868 * k as f64
        + 0.0001178 * t2
        - 0.000000155 * t3;
    jd1 += 0.00033 * ((166.56 + 132.87 * t - 0.009173 * t2) * dr).sin();

    let m = 359.2242 + 29.10535608 * k as f64 - 0.0000333 * t2 - 0.00000347 * t3;
    let mpr = 306.0253 + 385.81691806 * k as f64 + 0.0107306 * t2 + 0.00001236 * t3;
    let f = 21.2964 + 390.67050646 * k as f64 - 0.0016528 * t2 - 0.00000239 * t3;

    let mut c1 = (0.1734 - 0.000393 * t) * (m * dr).sin() + 0.0021 * (2.0 * dr * m).sin();
    c1 -= 0.4068 * (mpr * dr).sin() + 0.0161 * (2.0 * dr * mpr).sin();
    c1 -= 0.0004 * (3.0 * dr * mpr).sin();
    c1 += 0.0104 * (2.0 * f * dr).sin() - 0.0051 * ((m + mpr) * dr).sin();
    c1 -= 0.0074 * ((m - mpr) * dr).sin() + 0.0004 * ((2.0 * f + m) * dr).sin();
    c1 -= 0.0004 * ((2.0 * f - m) * dr).sin() - 0.0006 * ((2.0 * f + mpr) * dr).sin();
    c1 += 0.0010 * ((2.0 * f - mpr) * dr).sin() + 0.0005 * ((2.0 * mpr + m) * dr).sin();

    let deltat = if t < -11.0 {
        0.001 + 0.000839 * t + 0.0002261 * t2 - 0.00000845 * t3 - 0.000000081 * t * t3
    } else {
        -0.000278 + 0.000265 * t + 0.000262 * t2
    };

    jd1 + c1 - deltat
}

fn sun_longitude(jdn: f64) -> f64 {
    let t = (jdn - 2451545.0) / 36525.0;
    let t2 = t * t;
    let dr = PI / 180.0;
    let m = 357.52910 + 35999.05030 * t - 0.0001559 * t2 - 0.00000048 * t * t2;
    let l0 = 280.46645 + 36000.76983 * t + 0.0003032 * t2;
    let mut dl = (1.914600 - 0.004817 * t - 0.000014 * t2) * (dr * m).sin();
    dl += (0.019993 - 0.000101 * t) * (dr * 2.0 * m).sin() + 0.000290 * (dr * 3.0 * m).sin();
    let mut l = (l0 + dl) * dr;
    l -= PI * 2.0 * int(l / (PI * 2.0)) as f64;
    l
}

fn get_sun_longitude(day_number: i32, time_zone: f64) -> i32 {
    int(sun_longitude(day_number as f64 - 0.5 - time_zone / 24.0) / PI * 6.0)
}

fn get_new_moon_day(k: i32, time_zone: f64) -> i32 {
    int(new_moon(k) + 0.5 + time_zone / 24.0)
}

fn get_lunar_month_11(yyyy: i32, time_zone: f64) -> i32 {
    let off = jd_from_date(31, 12, yyyy) - 2415021;
    let k = int(off as f64 / 29.530588853);
    let mut nm = get_new_moon_day(k, time_zone);
    let sun_long = get_sun_longitude(nm, time_zone);
    if sun_long >= 9 {
        nm = get_new_moon_day(k - 1, time_zone);
    }
    nm
}

fn get_leap_month_offset(a11: i32, time_zone: f64) -> i32 {
    let k = int((a11 as f64 - 2415021.076998695) / 29.530588853 + 0.5);
    let mut last;
    let mut i = 1;
    let mut arc = get_sun_longitude(get_new_moon_day(k + i, time_zone), time_zone);
    loop {
        last = arc;
        i += 1;
        arc = get_sun_longitude(get_new_moon_day(k + i, time_zone), time_zone);
        if arc == last || i >= 14 {
            break;
        }
    }
    i - 1
}

fn can_chi_year(y: i32) -> String {
    let can = ["Giáp","Ất","Bính","Đinh","Mậu","Kỷ","Canh","Tân","Nhâm","Quý"];
    let chi = ["Tý","Sửu","Dần","Mão","Thìn","Tỵ","Ngọ","Mùi","Thân","Dậu","Tuất","Hợi"];
    format!("{} {}", can[(y + 6).rem_euclid(10) as usize], chi[(y + 8).rem_euclid(12) as usize])
}

fn can_chi_day(jdn: i32) -> String {
    let can = ["Giáp","Ất","Bính","Đinh","Mậu","Kỷ","Canh","Tân","Nhâm","Quý"];
    let chi = ["Tý","Sửu","Dần","Mão","Thìn","Tỵ","Ngọ","Mùi","Thân","Dậu","Tuất","Hợi"];
    format!("{} {}", can[(jdn + 9).rem_euclid(10) as usize], chi[(jdn + 1).rem_euclid(12) as usize])
}

fn holiday_name(sd: i32, sm: i32, ld: i32, lm: i32, leap: bool) -> String {
    if !leap {
        match (lm, ld) {
            (1, 1) => return "Tết Nguyên Đán".to_string(),
            (1, 15) => return "Rằm tháng Giêng".to_string(),
            (3, 10) => return "Giỗ Tổ Hùng Vương".to_string(),
            (5, 5) => return "Tết Đoan Ngọ".to_string(),
            (7, 15) => return "Lễ Vu Lan".to_string(),
            (8, 15) => return "Tết Trung Thu".to_string(),
            (12, 23) => return "Ông Công Ông Táo".to_string(),
            _ => {}
        }
    }
    match (sm, sd) {
        (1, 1) => "Tết Dương lịch".to_string(),
        (3, 8) => "Quốc tế Phụ nữ".to_string(),
        (4, 30) => "Giải phóng miền Nam".to_string(),
        (5, 1) => "Quốc tế Lao động".to_string(),
        (9, 2) => "Quốc khánh".to_string(),
        (11, 20) => "Nhà giáo Việt Nam".to_string(),
        (12, 25) => "Giáng sinh".to_string(),
        _ => String::new(),
    }
}

fn compute_lunar(dd: i32, mm: i32, yy: i32) -> LunarResult {
    let tz = 7.0;
    let day_number = jd_from_date(dd, mm, yy);
    let k = int((day_number as f64 - 2415021.076998695) / 29.530588853);
    let mut month_start = get_new_moon_day(k + 1, tz);
    if month_start > day_number {
        month_start = get_new_moon_day(k, tz);
    }
    let mut a11 = get_lunar_month_11(yy, tz);
    let lunar_year;
    let b11;
    if a11 >= month_start {
        lunar_year = yy;
        b11 = a11;
        a11 = get_lunar_month_11(yy - 1, tz);
    } else {
        lunar_year = yy + 1;
        b11 = get_lunar_month_11(yy + 1, tz);
    }
    let lunar_day = day_number - month_start + 1;
    let diff = int((month_start - a11) as f64 / 29.0);
    let mut lunar_leap = 0;
    let mut lunar_month = diff + 11;
    if b11 - a11 > 365 {
        let leap_off = get_leap_month_offset(a11, tz);
        if diff >= leap_off {
            lunar_month = diff + 10;
            if diff == leap_off {
                lunar_leap = 1;
            }
        }
    }
    if lunar_month > 12 {
        lunar_month -= 12;
    }
    let mut ly = lunar_year;
    if lunar_month >= 11 && diff < 4 {
        ly -= 1;
    }
    let hol = holiday_name(dd, mm, lunar_day, lunar_month, lunar_leap == 1);
    LunarResult {
        lunar_day,
        lunar_month,
        lunar_year: ly,
        is_leap: lunar_leap == 1,
        year_can_chi: can_chi_year(ly),
        month_can_chi: format!("Tháng {}", lunar_month),
        day_can_chi: can_chi_day(day_number),
        holiday: hol,
        jdn: day_number,
    }
}

fn compute_lunar_to_solar(ld: i32, lm: i32, ly: i32, leap: i32) -> SolarResult {
    let tz = 7.0;
    let (a11, b11) = if lm < 11 {
        (get_lunar_month_11(ly - 1, tz), get_lunar_month_11(ly, tz))
    } else {
        (get_lunar_month_11(ly, tz), get_lunar_month_11(ly + 1, tz))
    };
    let mut off = lm - 11;
    if off < 0 { off += 12; }
    if b11 - a11 > 365 {
        let leap_off = get_leap_month_offset(a11, tz);
        let mut leap_month = leap_off - 2;
        if leap_month < 0 { leap_month += 12; }
        if leap != 0 && lm != leap_month {
            return SolarResult { day: 0, month: 0, year: 0, valid: false };
        } else if leap != 0 || off >= leap_off {
            off += 1;
        }
    }
    let k = int(0.5 + (a11 as f64 - 2415021.076998695) / 29.530588853);
    let month_start = get_new_moon_day(k + off, tz);
    let jd = month_start + ld - 1;
    let (d, m, y) = date_from_jd(jd);
    SolarResult { day: d, month: m, year: y, valid: true }
}

#[tauri::command]
fn solar_to_lunar(dd: i32, mm: i32, yy: i32) -> LunarResult {
    compute_lunar(dd, mm, yy)
}

#[tauri::command]
fn lunar_to_solar(lunar_day: i32, lunar_month: i32, lunar_year: i32, is_leap: bool) -> SolarResult {
    compute_lunar_to_solar(lunar_day, lunar_month, lunar_year, if is_leap { 1 } else { 0 })
}

#[tauri::command]
fn get_month_calendar(year: i32, month: i32) -> Vec<DayInfo> {
    let days_in_month = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => if (year % 4 == 0 && year % 100 != 0) || year % 400 == 0 { 29 } else { 28 },
        _ => 30,
    };
    let mut out = Vec::new();
    for d in 1..=days_in_month {
        let l = compute_lunar(d, month, year);
        out.push(DayInfo {
            solar_day: d,
            solar_month: month,
            solar_year: year,
            lunar_day: l.lunar_day,
            lunar_month: l.lunar_month,
            lunar_year: l.lunar_year,
            is_leap: l.is_leap,
            holiday: l.holiday,
        });
    }
    out
}

#[tauri::command]
fn next_lunar_solar(lunar_day: i32, lunar_month: i32, is_leap: bool, cur_y: i32, cur_m: i32, cur_d: i32) -> SolarResult {
    let cur_jdn = jd_from_date(cur_d, cur_m, cur_y);
    let leap_flag = if is_leap { 1 } else { 0 };
    for y in cur_y..=(cur_y + 2) {
        let r = compute_lunar_to_solar(lunar_day, lunar_month, y, leap_flag);
        if r.valid {
            let jdn = jd_from_date(r.day, r.month, r.year);
            if jdn >= cur_jdn {
                return r;
            }
        }
    }
    SolarResult { day: 0, month: 0, year: 0, valid: false }
}

#[tauri::command]
fn get_device_info() -> String {
    format!("{{\"os\":\"{}\",\"arch\":\"{}\",\"family\":\"{}\"}}",
        std::env::consts::OS, std::env::consts::ARCH, std::env::consts::FAMILY)
}

#[tauri::command]
fn save_data(app: tauri::AppHandle, json_data: String) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    fs::write(dir.join("tienichz_data.json"), json_data).map_err(|e| e.to_string())
}

#[tauri::command]
fn load_data(app: tauri::AppHandle) -> Result<String, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let path = dir.join("tienichz_data.json");
    if !path.exists() { return Ok("".to_string()); }
    fs::read_to_string(path).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            solar_to_lunar,
            lunar_to_solar,
            get_month_calendar,
            next_lunar_solar,
            get_device_info,
            save_data,
            load_data
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}