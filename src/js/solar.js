    // =========================================================================
    // 2. NOAA SOLAR GEOMETRY & CLEAR-SKY IRRADIANCE
    // =========================================================================
    function computeSolarPosition(latDeg, lonDeg, dateStr, localHour, tzOffsetH) {
      const parts = (dateStr || "2026-06-21").split("-").map(Number);
      const year = parts[0] || 2026, month = parts[1] || 6, day = parts[2] || 21;
      const d = new Date(Date.UTC(year, month - 1, day));
      const start = new Date(Date.UTC(year, 0, 1));
      const doy = Math.floor((d - start) / 86400000) + 1;

      const utcHour = localHour - (Number.isFinite(tzOffsetH) ? tzOffsetH : 0);
      const gamma = ((2 * Math.PI) / 365) * (doy - 1 + (utcHour - 12) / 24);

      const eqtime = 229.18 * (
        0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
        - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma)
      );
      const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
        - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
        - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);

      const tst = (((utcHour * 60 + eqtime + 4 * lonDeg) % 1440) + 1440) % 1440;
      const haDeg = tst / 4 - 180;
      const ha = (haDeg * Math.PI) / 180;
      const lat = (latDeg * Math.PI) / 180;

      const east = -Math.cos(decl) * Math.sin(ha);
      const north = Math.cos(lat) * Math.sin(decl) - Math.sin(lat) * Math.cos(decl) * Math.cos(ha);
      const up = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha);

      const altDeg = (Math.asin(clamp(up, -1, 1)) * 180) / Math.PI;
      const azDeg = ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;

      const cosHa0 = clamp(-Math.tan(lat) * Math.tan(decl), -1, 1);
      const ha0Deg = (Math.acos(cosHa0) * 180) / Math.PI;
      const noonUtcMin = 720 - 4 * lonDeg - eqtime;
      const noonLocal = ((noonUtcMin / 60 + tzOffsetH) % 24 + 24) % 24;
      const isPolarDay = -Math.tan(lat) * Math.tan(decl) <= -1;
      const isPolarNight = -Math.tan(lat) * Math.tan(decl) >= 1;
      const dayHours = isPolarDay ? 24 : (isPolarNight ? 0 : (2 * ha0Deg) / 15);
      const sunrise = noonLocal - dayHours / 2;
      const sunset = noonLocal + dayHours / 2;

      return { azDeg, altDeg, east, north, up, vecSlab: [east, -north, up], sunrise, sunset, noonLocal, dayHours };
    }

    /** Meinel / Kasten-Young clear-sky Direct Normal Irradiance (W/m²). */
    function clearSkyDNI(altDeg) {
      if (altDeg <= 0.5) return 0;
      const sinAlt = Math.sin((altDeg * Math.PI) / 180);
      const am = 1 / (sinAlt + 0.50572 * Math.pow(altDeg + 6.07995, -1.6364));
      return 1361 * Math.pow(0.7, Math.pow(clamp(am, 1, 35), 0.678));
    }

    function getActiveSun() {
      if (state.sunReal) {
        return computeSolarPosition(state.geoLat, state.geoLon, state.sunDate, state.sunTime, state.sunTz);
      }
      const az = (state.sunManualAz * Math.PI) / 180;
      const el = (state.sunManualAlt * Math.PI) / 180;
      const east = Math.sin(az) * Math.cos(el);
      const north = -Math.cos(az) * Math.cos(el);
      const up = Math.sin(el);
      return { azDeg: state.sunManualAz, altDeg: state.sunManualAlt, east, north, up, vecSlab: [east, -north, up], sunrise: 6, sunset: 18, noonLocal: 12, dayHours: 12 };
    }

    function updateSunReadouts() {
      const s = getActiveSun();
      document.getElementById("st-sun-az").textContent = `${Math.round(s.azDeg)}° ${compassLabel(s.azDeg)}`;
      document.getElementById("st-sun-alt").textContent = `${s.altDeg.toFixed(1)}°`;
      document.getElementById("st-sun-day").textContent = s.dayHours > 0 && s.dayHours < 24
        ? `${fmtHours(s.sunrise)}–${fmtHours(s.sunset)}`
        : (s.dayHours >= 24 ? "24h Day" : "0h Night");
      const timeStr = state.sunReal ? fmtHours(state.sunTime) : "Manual";
      document.getElementById("pill-sun-text").textContent = `${s.altDeg > 0 ? "☀" : "☾"} ${timeStr} · ${Math.round(s.azDeg)}° / ${s.altDeg.toFixed(0)}°`;
      document.getElementById("sun-mode-badge").textContent = state.sunReal ? `${Math.abs(state.geoLat).toFixed(1)}°${state.geoLat >= 0 ? "N" : "S"}` : "Manual";
    }

    function toggleSunPlay() {
      const btn = document.getElementById("btn-sun-play");
      const pillBtn = document.getElementById("pill-sun-play");
      if (sunAnimTimer) {
        clearInterval(sunAnimTimer); sunAnimTimer = null;
        btn.textContent = "▶ Play Day Arc"; pillBtn.textContent = "▶"; pillBtn.classList.remove("playing");
        return;
      }
      if (!state.sunReal) {
        state.sunReal = true; document.getElementById("chk-sun-real").checked = true; syncSunControlsVisibility();
      }
      btn.textContent = "⏸ Pause Arc"; pillBtn.textContent = "⏸"; pillBtn.classList.add("playing");
      sunAnimTimer = setInterval(() => {
        const s = computeSolarPosition(state.geoLat, state.geoLon, state.sunDate, 12, state.sunTz);
        const minT = Math.max(0, s.sunrise - 0.5), maxT = Math.min(24, s.sunset + 0.5);
        state.sunTime += 0.25;
        if (state.sunTime > maxT || state.sunTime < minT) state.sunTime = minT;
        document.getElementById("sl-sun-time").value = state.sunTime;
        document.getElementById("val-sun-time").textContent = fmtHours(state.sunTime);
        updateSunReadouts();
        renderScene();
      }, 65);
    }

