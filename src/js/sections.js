    // =========================================================================
    // 6. INTERACTIVE CROSS-SECTION PROFILE RENDERER (A–A')
    // =========================================================================
    let lastSectionSeg = null;
    function renderSectionProfile(seg, svgOut = null) {
      lastSectionSeg = seg;
      const isSvg = Array.isArray(svgOut);
      const W = isSvg ? 720 : Math.max(200, Math.round(sectionCanvas.clientWidth || 520));
      const H = isSvg ? 200 : 118;
      if (!isSvg) {
        const dpr = window.devicePixelRatio || 1;
        if (sectionCanvas.width !== Math.round(W * dpr) || sectionCanvas.height !== Math.round(H * dpr)) {
          sectionCanvas.width = Math.round(W * dpr); sectionCanvas.height = Math.round(H * dpr);
        }
        secCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        secCtx.clearRect(0, 0, W, H);
        if(drawingPaper()){secCtx.fillStyle=drawingPaper();secCtx.fillRect(0,0,W,H);}
      }

      const mps = getMetersPerSlab();
      const spanM = Math.hypot(seg[2] - seg[0], seg[3] - seg[1]) * mps;
      const steps = 80;
      const samples = [];
      let minE = Infinity, maxE = -Infinity, maxGradePct = 0;

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const sx = seg[0] + (seg[2] - seg[0]) * t;
        const sy = seg[1] + (seg[3] - seg[1]) * t;
        const eM = state.terrain.enabled ? sampleTerrainM(sx, sy) : 0;
        if (eM < minE) minE = eM; if (eM > maxE) maxE = eM;
        samples.push({ t, sx, sy, eM, bldgH: 0 });
      }
      for (let i = 1; i < samples.length; i++) {
        const g = Math.abs(samples[i].eM - samples[i - 1].eM) / Math.max(0.1, spanM / steps) * 100;
        if (g > maxGradePct) maxGradePct = g;
      }

      // Intersect extruded buildings along the section cut
      const hScale = state.heightScale || 1;
      state.layers.forEach(l => {
        if (!l.visible || !l.extrude) return;
        l.primitives.forEach(p => {
          if (p.type !== "poly" || !p.h || !p.points?.length) return;
          const bHm = p.h * hScale * mps;
          samples.forEach(s => {
            if (pointInPoly(s.sx, s.sy, p.points) && bHm > s.bldgH) {
              s.bldgH = bHm;
              if (s.eM + bHm > maxE) maxE = s.eM + bHm;
            }
          });
        });
      });

      const waterLineM = state.terrain.minM + state.floodLevelM;
      if (state.analysisOverlay === "flood" && state.floodMode === "surge" && waterLineM > maxE) maxE = waterLineM + 1;
      const eLo = Math.floor(minE - 1), eHi = Math.max(eLo + 8, Math.ceil(maxE + 2));

      const padL = 38, padR = 14, padT = 14, padB = 22;
      const pX = t => padL + t * (W - padL - padR);
      const pY = e => H - padB - ((e - eLo) / (eHi - eLo)) * (H - padT - padB);
      const isDarkUi = document.documentElement.dataset.ui === "dark";
      const gridCol = isDarkUi ? "#252f3f" : "#e2e8f0";
      const txtCol = isDarkUi ? "#94a3b8" : "#64748b";
      const terrFill = isDarkUi ? "rgba(59,130,246,0.18)" : "rgba(15,23,42,0.08)";
      const terrLine = isDarkUi ? "#60a5fa" : "#1e293b";

      if (isSvg) {
        svgOut.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`);
        if(drawingPaper())svgOut.push(`<rect width="${W}" height="${H}" fill="${drawingPaper()}"/>`);
      }

      // Grid lines
      [0, 0.5, 1].forEach(f => {
        const y = padT + f * (H - padT - padB);
        const val = (eHi - f * (eHi - eLo)).toFixed(0) + "m";
        if (isSvg) {
          svgOut.push(`<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>`);
          svgOut.push(`<text x="${padL - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#64748b">${val}</text>`);
        } else {
          secCtx.strokeStyle = gridCol; secCtx.lineWidth = 1; secCtx.beginPath(); secCtx.moveTo(padL, y); secCtx.lineTo(W - padR, y); secCtx.stroke();
          secCtx.fillStyle = txtCol; secCtx.font = "600 9px Inter, sans-serif"; secCtx.textAlign = "right"; secCtx.fillText(val, padL - 5, y + 3);
        }
      });

      // Flood water line overlay
      if (state.analysisOverlay === "flood" && state.floodMode === "surge") {
        const wy = clamp(pY(waterLineM), padT, H - padB);
        if (isSvg) svgOut.push(`<rect x="${padL}" y="${wy.toFixed(1)}" width="${W - padL - padR}" height="${(H - padB - wy).toFixed(1)}" fill="rgba(14,165,233,0.28)"/><line x1="${padL}" y1="${wy.toFixed(1)}" x2="${W - padR}" y2="${wy.toFixed(1)}" stroke="#0284c7" stroke-width="1.5" stroke-dasharray="4 3"/>`);
        else {
          secCtx.fillStyle = "rgba(14,165,233,0.24)"; secCtx.fillRect(padL, wy, W - padL - padR, H - padB - wy);
          secCtx.strokeStyle = "#0284c7"; secCtx.lineWidth = 1.4; secCtx.setLineDash([4, 3]); secCtx.beginPath(); secCtx.moveTo(padL, wy); secCtx.lineTo(W - padR, wy); secCtx.stroke(); secCtx.setLineDash([]);
        }
      }

      // Building silhouette blocks along cut
      if (isSvg) {
        samples.forEach((s, i) => {
          if (s.bldgH > 0.5 && i < samples.length - 1) {
            const x = pX(s.t), bw = (W - padL - padR) / steps + 0.8;
            svgOut.push(`<rect x="${x.toFixed(1)}" y="${pY(s.eM + s.bldgH).toFixed(1)}" width="${bw.toFixed(1)}" height="${(pY(s.eM) - pY(s.eM + s.bldgH)).toFixed(1)}" fill="#334155" opacity="0.82"/>`);
          }
        });
      } else {
        secCtx.fillStyle = isDarkUi ? "#cbd5e1" : "#334155";
        const bw = (W - padL - padR) / steps + 0.7;
        samples.forEach((s, i) => {
          if (s.bldgH > 0.5 && i < samples.length - 1) secCtx.fillRect(pX(s.t), pY(s.eM + s.bldgH), bw, pY(s.eM) - pY(s.eM + s.bldgH));
        });
      }

      // Terrain Profile polygon
      const pts = samples.map(s => `${pX(s.t).toFixed(1)},${pY(s.eM).toFixed(1)}`);
      const fillD = `M${padL},${H - padB} L${pts.join(" L")} L${W - padR},${H - padB} Z`;
      const strokeD = `M${pts.join(" L")}`;
      if (isSvg) {
        svgOut.push(`<path d="${fillD}" fill="rgba(15,23,42,0.1)"/><path d="${strokeD}" fill="none" stroke="#0f172a" stroke-width="2"/>`);
        svgOut.push(`<text x="${padL}" y="${H - 6}" font-size="9.5" font-weight="700" fill="#ef4444">A (0m)</text>`);
        svgOut.push(`<text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="9.5" font-weight="700" fill="#ef4444">A' (${spanM.toFixed(0)}m)</text></svg>`);
      } else {
        secCtx.beginPath(); secCtx.moveTo(padL, H - padB); samples.forEach(s => secCtx.lineTo(pX(s.t), pY(s.eM))); secCtx.lineTo(W - padR, H - padB); secCtx.closePath();
        secCtx.fillStyle = terrFill; secCtx.fill();
        secCtx.beginPath(); samples.forEach((s, i) => i === 0 ? secCtx.moveTo(pX(s.t), pY(s.eM)) : secCtx.lineTo(pX(s.t), pY(s.eM)));
        secCtx.strokeStyle = terrLine; secCtx.lineWidth = 2; secCtx.stroke();
        secCtx.fillStyle = "#ef4444"; secCtx.font = "800 9.5px Inter, sans-serif";
        secCtx.textAlign = "left"; secCtx.fillText("A (0m)", padL, H - 6);
        secCtx.textAlign = "right"; secCtx.fillText(`A' (${spanM.toFixed(0)}m)`, W - padR, H - 6);
        document.getElementById("section-stats").textContent = `Max Grade ${maxGradePct.toFixed(1)}% · Δ${(maxE - minE).toFixed(1)}m`;
      }
    }

