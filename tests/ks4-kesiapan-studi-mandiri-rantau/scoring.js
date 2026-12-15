/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KS4 (Versi 2.0)
   APACA Overseas & Independent Study Readiness Inventory (AOISRI)
   Sinkron 100% dengan rubrik.json v2.0.
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KS4_Scoring = {
  // Daftar urutan kanonik 5 dimensi sesuai rubrik.json v2.0
  CANONICAL_DIMENSIONS: [
    "Independence",
    "Stress Resilience",
    "Openness",
    "Cultural Intelligence",
    "Academic Self-Regulation"
  ],

  /**
   * Normalisasi nama kategori dari soal.json agar selalu cocok dengan kunci rubrik.json.
   * Memperbaiki bug lama "Academic Self-Reg." vs "Academic Self-Regulation".
   */
  _normalizeKategori(rawKat) {
    if (!rawKat) return null;
    const cleaned = String(rawKat).trim().toLowerCase();

    if (cleaned.includes("independence")) return "Independence";
    if (cleaned.includes("stress") || cleaned.includes("resilience")) return "Stress Resilience";
    if (cleaned.includes("openness")) return "Openness";
    if (cleaned.includes("cultural") || cleaned === "cq") return "Cultural Intelligence";
    if (cleaned.includes("academic") || cleaned.includes("self-reg")) return "Academic Self-Regulation";

    return String(rawKat).trim();
  },

  /**
   * Menentukan tingkat skor dimensi ("Rendah" | "Sedang" | "Tinggi")
   */
  _getDimensionLevel(pct) {
    if (pct >= 66) return "Tinggi";
    if (pct >= 36) return "Sedang";
    return "Rendah";
  },

  /**
   * Menentukan prioritas perhatian berdasarkan jarak dari Zona Aman (70%)
   */
  _getPriorityBadge(pct, safeZone) {
    if (pct >= safeZone) return { label: "Pertahankan", warna: "emerald" };
    if (pct >= 55) return { label: "Pantau & Kuatkan", warna: "amber" };
    return { label: "Prioritas Latihan", warna: "rose" };
  },

  /**
   * Uji Validitas Respons 3-Lapis:
   * 1. Response Invariance (seluruh jawaban seragam)
   * 2. Extreme Response Style (> 75% memilih 1 atau 4)
   * 3. Internal Consistency (selisih rata-rata Favorable vs Unfavorable per dimensi)
   */
  _evaluateValidity(answers, soalData, rubrikData, favStats, unfavStats) {
    const validitasRubrik = (rubrikData && rubrikData.validitas_respons) ? rubrikData.validitas_respons : {};
    const answerValues = Object.values(answers)
      .map(v => Number(v))
      .filter(v => !Number.isNaN(v) && v >= 1 && v <= 4);

    const totalAnswered = answerValues.length;
    const totalSoal = (soalData && Array.isArray(soalData.questions) && soalData.questions.length > 0)
      ? soalData.questions.length
      : 50;

    // 1. Cek Jawaban Seragam (Invalid)
    const uniqueAnswers = new Set(answerValues);
    if (totalAnswered >= Math.min(totalSoal, 50) && uniqueAnswers.size === 1) {
      const info = validitasRubrik.INVALID_SERAGAM || {};
      return {
        isInvalid: true,
        kode: "INVALID_SERAGAM",
        status_label: info.status_label || "TIDAK VALID (RESPONS SERAGAM)",
        badge_warna: info.badge_warna || "rose",
        judul: info.judul || "Terdeteksi Pola Jawaban Seragam pada Seluruh Butir",
        deskripsi: info.deskripsi || "Jawaban terdeteksi seragam pada seluruh butir soal.",
        metrik: {
          total_terjawab: totalAnswered,
          persen_ekstrem: (answerValues[0] === 1 || answerValues[0] === 4) ? 100 : 0,
          dimensi_inkonsisten: 0,
          skor_konsistensi: 0
        }
      };
    }

    // 2. Hitung rasio respons ekstrem (nilai mentah 1 atau 4)
    const extremeCount = answerValues.filter(v => v === 1 || v === 4).length;
    const extremePct = totalAnswered > 0 ? Math.round((extremeCount / totalAnswered) * 100) : 0;

    // 3. Hitung konsistensi internal (Favorable vs Unfavorable dalam dimensi yang sama)
    let inconsistentDimCount = 0;
    let totalGap = 0;
    let comparedDims = 0;

    this.CANONICAL_DIMENSIONS.forEach(dim => {
      const f = favStats[dim];
      const u = unfavStats[dim];
      if (f && u && f.count > 0 && u.count > 0) {
        const meanFav = f.sum / f.count;
        const meanUnfav = u.sum / u.count;
        const gap = Math.abs(meanFav - meanUnfav);
        totalGap += gap;
        comparedDims += 1;
        if (gap >= 1.35) {
          inconsistentDimCount += 1;
        }
      }
    });

    const avgGap = comparedDims > 0 ? (totalGap / comparedDims) : 0;
    // Konversi rata-rata gap (0..3) menjadi indeks konsistensi (100%..0%)
    const consistencyScore = Math.max(0, Math.min(100, Math.round((1 - (avgGap / 3)) * 100)));

    let kodeValiditas = "VALID_KONSISTEN";
    if (inconsistentDimCount >= 2 || avgGap >= 1.15) {
      kodeValiditas = "PERLU_VERIFIKASI_INKONSISTEN";
    } else if (extremePct > 75) {
      kodeValiditas = "PERLU_VERIFIKASI_EKSTREM";
    }

    const info = validitasRubrik[kodeValiditas] || {};
    return {
      isInvalid: false,
      kode: kodeValiditas,
      status_label: info.status_label || "VALID & KONSISTEN",
      badge_warna: info.badge_warna || "emerald",
      judul: info.judul || "Pola Respons Valid",
      deskripsi: info.deskripsi || "-",
      metrik: {
        total_terjawab: totalAnswered,
        persen_ekstrem: extremePct,
        dimensi_inkonsisten: inconsistentDimCount,
        skor_konsistensi: consistencyScore
      }
    };
  },

  /**
   * Pemetaan Arketipe Lintas-Dimensi (9 Arketipe di rubrik.json)
   * Menggunakan evaluasi holistik + bobot kontras terkuat agar akurat pada profil kompleks.
   */
  _detectArchetype(dimPct, globalIndex, rubrikData) {
    const arketipeMap = (rubrikData && rubrikData.arketipe_lintas_dimensi) ? rubrikData.arketipe_lintas_dimensi : {};

    const ind = dimPct["Independence"] ?? 0;
    const str = dimPct["Stress Resilience"] ?? 0;
    const opn = dimPct["Openness"] ?? 0;
    const cq  = dimPct["Cultural Intelligence"] ?? 0;
    const aca = dimPct["Academic Self-Regulation"] ?? 0;

    const allVals = [ind, str, opn, cq, aca];
    const minVal = Math.min(...allVals);
    const lowCount = allVals.filter(v => v <= 35).length;
    const belowHalfCount = allVals.filter(v => v < 50).length;

    let selectedKey = "STEADY_ADAPTER";

    // 1. Cek Profil Matang Menyeluruh
    if ((minVal >= 66) || (globalIndex >= 82 && minVal >= 60)) {
      selectedKey = "RESILIENT_NAVIGATOR";
    }
    // 2. Cek Profil Inkubasi / Rendah Menyeluruh
    else if (globalIndex <= 42 || lowCount >= 3 || (belowHalfCount >= 4 && Math.max(...allVals) < 60)) {
      selectedKey = "SHELTERED_LEARNER";
    }
    // 3. Evaluasi Pola Kontras Lintas-Dimensi (pilih kontras paling dominan)
    else {
      const candidates = [];

      // Enthusiastic Explorer: Openness tinggi, Independence tertinggal
      if (opn >= 62 && ind <= 55 && (opn - ind) >= 15) {
        candidates.push({ key: "ENTHUSIASTIC_EXPLORER", score: (opn - ind) + (opn >= 70 ? 10 : 0) });
      }

      // Anxious Achiever: Academic tinggi, Stress Resilience tertinggal
      if (aca >= 62 && str <= 55 && (aca - str) >= 15) {
        candidates.push({ key: "ANXIOUS_ACHIEVER", score: (aca - str) + (aca >= 70 ? 10 : 0) });
      }

      // Self-Reliant Lone Wolf: Independence tinggi, CQ atau Openness rendah
      const culturalMin = Math.min(cq, opn);
      if (ind >= 62 && culturalMin <= 55 && (ind - culturalMin) >= 15) {
        candidates.push({ key: "LONE_WOLF", score: (ind - culturalMin) + (cq <= 45 ? 8 : 0) });
      }

      // Social Chameleon: CQ & Openness kuat, Academic tertinggal
      const socialAvg = (cq + opn) / 2;
      if ((cq >= 62 || opn >= 62) && aca <= 55 && (socialAvg - aca) >= 15) {
        candidates.push({ key: "SOCIAL_CHAMELEON", score: (socialAvg - aca) + (aca <= 45 ? 10 : 0) });
      }

      // Comfort-Zone Scholar: Openness rendah, tapi Academic atau Independence cukup baik
      const structuredMax = Math.max(aca, ind);
      if (opn <= 50 && structuredMax >= 55 && (structuredMax - opn) >= 12) {
        candidates.push({ key: "COMFORT_ZONE_SCHOLAR", score: (structuredMax - opn) + (opn <= 35 ? 10 : 0) });
      }

      // Sensitive Idealist: Stress Resilience rendah, namun Openness/CQ cukup baik
      const idealistMax = Math.max(opn, cq);
      if (str <= 50 && idealistMax >= 55 && (idealistMax - str) >= 12) {
        candidates.push({ key: "EMOTIONAL_IDEALIST", score: (idealistMax - str) + (str <= 35 ? 10 : 0) });
      }

      if (candidates.length > 0) {
        candidates.sort((a, b) => b.score - a.score);
        selectedKey = candidates[0].key;
      } else if (globalIndex < 50) {
        selectedKey = "SHELTERED_LEARNER";
      } else {
        selectedKey = "STEADY_ADAPTER";
      }
    }

    const detail = arketipeMap[selectedKey] || {};
    return {
      kode: selectedKey,
      nama_arketipe: detail.nama_arketipe || "The Steady Adapter",
      julukan: detail.julukan || "-",
      tagline: detail.tagline || "-",
      deskripsi_dinamika: detail.deskripsi_dinamika || "-",
      pola_pikir_khas: detail.pola_pikir_khas || "-",
      jebakan_psikologis: detail.jebakan_psikologis || "-",
      kunci_penyeimbang: detail.kunci_penyeimbang || "-"
    };
  },

  /**
   * Simulasi Prediksi Fase Adaptasi 6 Bulan Pertama (U-Curve)
   */
  _buildUCurveForecast(dimPct, rubrikData) {
    const uRubrik = (rubrikData && rubrikData.prediksi_fase_adaptasi_ucurve)
      ? rubrikData.prediksi_fase_adaptasi_ucurve
      : {};

    const phaseKeys = ["fase_1_bulan_1", "fase_2_bulan_2_3", "fase_3_bulan_4_6"];

    return phaseKeys.map((key, idx) => {
      const faseCfg = uRubrik[key];
      if (!faseCfg) return null;

      const dims = Array.isArray(faseCfg.dimensi_acuan) ? faseCfg.dimensi_acuan : [];
      const scores = dims.map(d => dimPct[d] ?? 0);
      const avgScore = scores.length > 0
        ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
        : 0;
      const minScore = scores.length > 0 ? Math.min(...scores) : 0;

      let riskKey = "risiko_sedang";
      if (avgScore < 50 || minScore <= 35) {
        riskKey = "risiko_tinggi";
      } else if (avgScore >= 70 && minScore >= 55) {
        riskKey = "risiko_rendah";
      }

      const selected = faseCfg[riskKey] || {};
      return {
        urutan: idx + 1,
        kode_fase: key,
        periode: faseCfg.periode || "-",
        nama_fase: faseCfg.nama_fase || "-",
        dimensi_acuan: dims,
        skor_fase: avgScore,
        level_risiko: riskKey,
        label_risiko: selected.label_risiko || "-",
        warna: selected.warna || "amber",
        judul_prediksi: selected.judul_prediksi || "-",
        narasi_prediksi: selected.narasi_prediksi || "-",
        strategi_antisipasi: selected.strategi_antisipasi || "-"
      };
    }).filter(Boolean);
  },

  /**
   * Menyusun Roadmap 30-60-90 Hari secara dinamis dari 2 dimensi terlemah peserta
   */
  _buildPersonalRoadmap(weakestTwo, rubrikData) {
    const dimRubrik = (rubrikData && rubrikData.rubrik_deskripsi_dimensi) ? rubrikData.rubrik_deskripsi_dimensi : {};

    const roadmap = {
      dimensi_fokus: weakestTwo.map(d => ({
        kategori: d.kategori,
        label_singkat: d.label_singkat,
        percentage: d.percentage,
        level: d.level
      })),
      tahap_1_pra_keberangkatan: [],
      tahap_2_minggu_awal: [],
      tahap_3_stabilisasi: []
    };

    weakestTwo.forEach(dim => {
      const cfg = dimRubrik[dim.kategori] || {};
      const rp = cfg.roadmap_persiapan || {};

      (rp.pra_keberangkatan_h30 || []).forEach(aksi => {
        roadmap.tahap_1_pra_keberangkatan.push({
          sumber_dimensi: dim.label_singkat,
          skor_dimensi: dim.percentage,
          aksi: aksi
        });
      });

      (rp.minggu_awal_survival || []).forEach(aksi => {
        roadmap.tahap_2_minggu_awal.push({
          sumber_dimensi: dim.label_singkat,
          skor_dimensi: dim.percentage,
          aksi: aksi
        });
      });

      (rp.stabilisasi_hari_30_90 || []).forEach(aksi => {
        roadmap.tahap_3_stabilisasi.push({
          sumber_dimensi: dim.label_singkat,
          skor_dimensi: dim.percentage,
          aksi: aksi
        });
      });
    });

    return roadmap;
  },

  /**
   * Memilih Panduan Orang Tua / Wali (Matriks 2x2 Independence x Stress Resilience)
   */
  _selectParentGuide(dimPct, globalIndex, rubrikData) {
    const parentMap = (rubrikData && rubrikData.panduan_orang_tua_wali) ? rubrikData.panduan_orang_tua_wali : {};
    const ind = dimPct["Independence"] ?? 0;
    const str = dimPct["Stress Resilience"] ?? 0;

    let key = "MITRA_DEWASA_OTONOM";
    if ((ind < 60 && str < 60) || globalIndex < 55) {
      key = "PENDAMPINGAN_INTENSIF_TERSTRUKTUR";
    } else if (ind < 60 && str >= 60) {
      key = "LEPAS_BERTAHAP_FOKUS_LOGISTIK";
    } else if (ind >= 60 && str < 60) {
      key = "JANGKAR_EMOSIONAL_JARAK_JAUH";
    }

    const guide = parentMap[key] || {};
    return {
      kode: key,
      judul_pola: guide.judul_pola || "-",
      ringkasan_pendekatan: guide.ringkasan_pendekatan || "-",
      frekuensi_komunikasi_ideal: guide.frekuensi_komunikasi_ideal || "-",
      lakukan_dos: Array.isArray(guide.lakukan_dos) ? guide.lakukan_dos : [],
      hindari_donts: Array.isArray(guide.hindari_donts) ? guide.hindari_donts : []
    };
  },

  /**
   * Menyusun Narasi Eksekutif Personal (Senior Psychologist's Synthesis)
   */
  _composeExecutiveNarrative(userSession, globalIndex, matchedNorm, coreStrength, primaryBlindspot, arketipe, profileSpread) {
    const rawNama = (userSession && userSession.nama_lengkap) ? String(userSession.nama_lengkap).trim() : "";
    const subjek = rawNama ? rawNama : "Anda";

    const kalimatPembuka = `Secara menyeluruh, ${subjek} memperoleh Adaptability Index sebesar ${globalIndex}% yang berada pada kategori ${matchedNorm.kategori}.`;

    const kalimatArketipe = `Dari pola interaksi kelima dimensi, profil ini membentuk arketipe "${arketipe.nama_arketipe}" (${arketipe.julukan}).`;

    const kalimatKekuatanDanCelah = coreStrength.kategori === primaryBlindspot.kategori
      ? `Seluruh dimensi berada pada tingkat capaian yang seragam (${coreStrength.percentage}%).`
      : `Modal adaptasi terbesar terletak pada ${coreStrength.label_singkat} (${coreStrength.percentage}%), sedangkan area yang paling membutuhkan perhatian sebelum keberangkatan adalah ${primaryBlindspot.label_singkat} (${primaryBlindspot.percentage}%).`;

    const kalimatSpread = profileSpread.kode === "TIMPANG"
      ? ` Mengingat adanya jarak yang cukup lebar (${profileSpread.selisih}%) antara kekuatan tertinggi dan titik terlemah, penguatan terarah pada ${primaryBlindspot.label_singkat} menjadi kunci utama agar keunggulan di sisi lain dapat bekerja optimal di perantauan.`
      : ` Keseimbangan profil berada pada kategori ${profileSpread.label}, sehingga strategi persiapan dapat difokuskan secara terukur melalui peta jalan 30-60-90 hari pada bagian akhir laporan ini.`;

    return `${kalimatPembuka} ${kalimatArketipe} ${kalimatKekuatanDanCelah}${kalimatSpread}`;
  },

  /**
   * FUNGSI UTAMA: Menghitung seluruh skor, validitas, dan paket analisis premium KS4 v2.0
   * @param {object} answers - Objek jawaban { questionId: value (1..4) }
   * @param {object} soalData - Master data dari soal.json
   * @param {object} rubrikData - Master data dari rubrik.json v2.0
   * @param {object} [userSession] - Opsional, sesi peserta untuk personalisasi narasi eksekutif
   */
  evaluate(answers, soalData, rubrikData, userSession = null) {
    const safeAnswers = answers && typeof answers === "object" ? answers : {};
    const totalAnsweredKeys = Object.keys(safeAnswers).length;

    if (totalAnsweredKeys === 0) {
      return {
        isInvalid: true,
        message: "Data jawaban tidak ditemukan. Silakan selesaikan pengisian asesmen KS4 terlebih dahulu."
      };
    }

    const rawScores = {};
    const itemCounts = {};
    const favStats = {};
    const unfavStats = {};

    this.CANONICAL_DIMENSIONS.forEach(dim => {
      rawScores[dim] = 0;
      itemCounts[dim] = 0;
      favStats[dim] = { sum: 0, count: 0 };
      unfavStats[dim] = { sum: 0, count: 0 };
    });

    // 1. Kalkulasi Skor Mentah (RS) dengan Bobot Favorable & Unfavorable
    // Favorable: STS=1, TS=2, S=3, SS=4
    // Unfavorable: STS=4, TS=3, S=2, SS=1
    let grandRawScore = 0;
    let totalCountedItems = 0;

    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        const canonicalKat = this._normalizeKategori(q.kategori);
        const ansVal = Number(safeAnswers[q.id]) || 1;
        const clampedAns = Math.max(1, Math.min(4, ansVal));
        const isUnfavorable = String(q.type || "").trim().toLowerCase() === "unfavorable";
        const finalItemScore = isUnfavorable ? (5 - clampedAns) : clampedAns;

        if (canonicalKat && rawScores[canonicalKat] !== undefined) {
          rawScores[canonicalKat] += finalItemScore;
          itemCounts[canonicalKat] += 1;
          grandRawScore += finalItemScore;
          totalCountedItems += 1;

          if (isUnfavorable) {
            unfavStats[canonicalKat].sum += finalItemScore;
            unfavStats[canonicalKat].count += 1;
          } else {
            favStats[canonicalKat].sum += finalItemScore;
            favStats[canonicalKat].count += 1;
          }
        }
      });
    }

    // 2. Uji Validitas Respons 3-Lapis
    const validitas = this._evaluateValidity(safeAnswers, soalData, rubrikData, favStats, unfavStats);
    if (validitas.isInvalid) {
      return {
        isInvalid: true,
        validitas: validitas,
        message: validitas.deskripsi
      };
    }

    // 3. Hitung Indeks per Dimensi (%) & Ekstraksi Bedah Diagnostik Lengkap
    const ambangZonaAman = (rubrikData && typeof rubrikData.ambang_zona_aman === "number")
      ? rubrikData.ambang_zona_aman
      : 70;

    const dimRubrik = (rubrikData && rubrikData.rubrik_deskripsi_dimensi)
      ? rubrikData.rubrik_deskripsi_dimensi
      : {};

    const dimensionPercentages = {};
    const dimensionLevels = {};
    const dimensionRows = [];
    const dimensionDetails = [];

    this.CANONICAL_DIMENSIONS.forEach(kategori => {
      const rs = rawScores[kategori] || 0;
      const count = itemCounts[kategori] || 10;
      const minDimScore = count * 1;
      const maxDimScore = count * 4;
      const range = maxDimScore - minDimScore;

      const dimPct = range > 0
        ? Math.max(0, Math.min(100, Math.round(((rs - minDimScore) / range) * 100)))
        : 0;

      const levelText = this._getDimensionLevel(dimPct);
      const gapZonaAman = dimPct - ambangZonaAman;
      const prioritas = this._getPriorityBadge(dimPct, ambangZonaAman);

      dimensionPercentages[kategori] = dimPct;
      dimensionLevels[kategori] = levelText;

      const dimInfo = dimRubrik[kategori] || {};
      const dimAnalisis = (dimInfo.analisis_tingkat_skor && dimInfo.analisis_tingkat_skor[levelText])
        ? dimInfo.analisis_tingkat_skor[levelText]
        : {};

      const labelSingkat = dimInfo.label_singkat || kategori;

      dimensionRows.push({
        dimensi: kategori,
        label_singkat: labelSingkat,
        rs: rs,
        max_rs: maxDimScore,
        percentage: dimPct,
        level: levelText,
        gap_zona_aman: gapZonaAman,
        prioritas: prioritas
      });

      dimensionDetails.push({
        kategori: kategori,
        judul_dimensi: dimInfo.judul_dimensi || kategori,
        label_singkat: labelSingkat,
        deskripsi_umum: dimInfo.deskripsi_umum || "-",
        peran_sebagai_kekuatan: dimInfo.peran_sebagai_kekuatan || "-",
        risiko_sebagai_blindspot: dimInfo.risiko_sebagai_blindspot || "-",
        rs: rs,
        max_rs: maxDimScore,
        percentage: dimPct,
        level: levelText,
        rentang_label: dimAnalisis.rentang_label || levelText,
        gap_zona_aman: gapZonaAman,
        prioritas: prioritas,
        kondisi: dimAnalisis.kondisi || "-",
        deskripsi_spesifik: dimAnalisis.deskripsi_spesifik || "-",
        manifestasi_perilaku_harian: Array.isArray(dimAnalisis.manifestasi_perilaku_harian)
          ? dimAnalisis.manifestasi_perilaku_harian
          : [],
        dampak_adaptasi: dimAnalisis.dampak_adaptasi || "-",
        sinyal_peringatan_dini: Array.isArray(dimAnalisis.sinyal_peringatan_dini)
          ? dimAnalisis.sinyal_peringatan_dini
          : [],
        protokol_kebiasaan_mikro: Array.isArray(dimAnalisis.protokol_kebiasaan_mikro)
          ? dimAnalisis.protokol_kebiasaan_mikro
          : [],
        rekomendasi_pengembangan: dimAnalisis.rekomendasi_pengembangan || "-"
      });
    });

    // 4. Formula Adaptability Index Global (%)
    // Manual Book KS4 (50 item): Index (%) = (RStotal - 50) / 150 * 100
    const effectiveItems = totalCountedItems > 0 ? totalCountedItems : 50;
    const minTotalScore = effectiveItems * 1;
    const totalRange = effectiveItems * 3;
    const globalIndex = totalRange > 0
      ? Math.round(((grandRawScore - minTotalScore) / totalRange) * 100)
      : 0;
    const safeAdaptabilityIndex = Math.max(0, Math.min(100, globalIndex));

    // 5. Pencocokan Norma Global berbasis angka min_skor & max_skor (menutup celah skor 85%)
    const normaList = (rubrikData && Array.isArray(rubrikData.norma_kategorisasi_global))
      ? rubrikData.norma_kategorisasi_global
      : [];

    let matchedNorm = normaList.find(n =>
      typeof n.min_skor === "number" &&
      typeof n.max_skor === "number" &&
      safeAdaptabilityIndex >= n.min_skor &&
      safeAdaptabilityIndex <= n.max_skor
    );

    if (!matchedNorm) {
      matchedNorm = {
        id: "SIAP",
        rentang_skor_persen: "70% - 84%",
        kategori: "Siap (Taraf Aman)",
        label_status: "SIAP",
        intensitas_pendampingan: "RINGAN",
        deskripsi_kondisi: "Anda memiliki ketangguhan mental dan fleksibilitas yang memadai untuk beradaptasi di rantau.",
        implikasi_pemberangkatan: "Dapat diberangkatkan dengan aman.",
        tindakan_lanjutan: "Susun Rencana Adaptasi Personal untuk memperkuat dimensi terlemah Anda."
      };
    }

    // Critical Flag Triggered (< 55% sesuai threshold rubrik.json)
    const criticalThreshold = (rubrikData && rubrikData.protokol_intervensi_pra_keberangkatan && typeof rubrikData.protokol_intervensi_pra_keberangkatan.critical_flag_threshold === "number")
      ? rubrikData.protokol_intervensi_pra_keberangkatan.critical_flag_threshold
      : 55;
    const isCritical = safeAdaptabilityIndex < criticalThreshold;

    const pesanCriticalFlag = (rubrikData && rubrikData.pesan_critical_flag)
      ? rubrikData.pesan_critical_flag
      : {
          judul: "PERHATIAN KLINIS: INDIKATOR KERENTANAN ADAPTASI TINGGI",
          isi: "Adaptability Index Anda berada di bawah ambang aman 55%. Disarankan mengikuti pembinaan terstruktur sebelum keberangkatan."
        };

    // 6. Pemeringkatan Dimensi -> Core Strength, Primary Blindspot & Profile Spread
    const rankedDimensions = [...dimensionDetails].sort((a, b) => {
      if (b.percentage !== a.percentage) return b.percentage - a.percentage;
      return b.rs - a.rs;
    });

    const coreStrength = rankedDimensions[0];
    const primaryBlindspot = rankedDimensions[rankedDimensions.length - 1];
    const weakestTwo = rankedDimensions.slice(-2).reverse(); // Terlemah #1 lalu Terlemah #2

    const spreadSelisih = coreStrength.percentage - primaryBlindspot.percentage;
    let spreadKey = "MERATA";
    if (spreadSelisih > 30) {
      spreadKey = "TIMPANG";
    } else if (spreadSelisih > 15) {
      spreadKey = "VARIATIF";
    }

    const spreadMap = (rubrikData && rubrikData.analisis_keseimbangan_profil)
      ? rubrikData.analisis_keseimbangan_profil
      : {};
    const spreadInfo = spreadMap[spreadKey] || {};
    const profileSpread = {
      kode: spreadKey,
      selisih: spreadSelisih,
      tertinggi: { label: coreStrength.label_singkat, percentage: coreStrength.percentage },
      terendah: { label: primaryBlindspot.label_singkat, percentage: primaryBlindspot.percentage },
      label: spreadInfo.label || spreadKey,
      deskripsi: spreadInfo.deskripsi || "-",
      implikasi_strategis: spreadInfo.implikasi_strategis || "-"
    };

    // 7. Arketipe Lintas-Dimensi
    const arketipe = this._detectArchetype(dimensionPercentages, safeAdaptabilityIndex, rubrikData);

    // 8. Narasi Eksekutif Personal
    const narasiEksekutif = this._composeExecutiveNarrative(
      userSession,
      safeAdaptabilityIndex,
      matchedNorm,
      coreStrength,
      primaryBlindspot,
      arketipe,
      profileSpread
    );

    // 9. Prediksi Fase Adaptasi 6 Bulan (U-Curve)
    const uCurveForecast = this._buildUCurveForecast(dimensionPercentages, rubrikData);

    // 10. Roadmap Persiapan Personal 30-60-90 Hari (berbasis 2 dimensi terlemah)
    const roadmapPersonal = this._buildPersonalRoadmap(weakestTwo, rubrikData);

    // 11. Panduan Khusus Orang Tua / Wali
    const panduanOrangTua = this._selectParentGuide(dimensionPercentages, safeAdaptabilityIndex, rubrikData);

    // 12. Prosedur Konselor Berbasis Intensitas
    const intensitas = matchedNorm.intensitas_pendampingan || (isCritical ? "INTENSIF" : "MODERAT");
    const prosedurMap = (rubrikData && rubrikData.protokol_intervensi_pra_keberangkatan && rubrikData.protokol_intervensi_pra_keberangkatan.prosedur_berdasarkan_intensitas)
      ? rubrikData.protokol_intervensi_pra_keberangkatan.prosedur_berdasarkan_intensitas
      : {};
    const prosedurKonselor = Array.isArray(prosedurMap[intensitas])
      ? prosedurMap[intensitas]
      : ["Lakukan pembekalan rutinitas pra-keberangkatan dan pemantauan berkala."];

    // 13. Catatan Klinis & Penanggung Jawab (Tim Asesmen APACA, SIPP "-")
    const catatanKlinis = (rubrikData && rubrikData.catatan_klinis_dan_etika)
      ? rubrikData.catatan_klinis_dan_etika
      : { judul: "Catatan Klinis & Etika Asesmen", poin_catatan: [] };

    const penanggungJawab = (rubrikData && rubrikData.psikolog_penanggung_jawab)
      ? rubrikData.psikolog_penanggung_jawab
      : { nama: "Tim Asesmen APACA", sipp: "-" };

    return {
      isInvalid: false,
      versi_laporan: (rubrikData && rubrikData.versi_rubrik) || "2.0",
      ambangZonaAman: ambangZonaAman,
      grandRawScore: grandRawScore,
      maxGrandRawScore: effectiveItems * 4,
      adaptabilityIndex: safeAdaptabilityIndex,
      matchedNorm: matchedNorm,
      isCritical: isCritical,
      pesanCriticalFlag: pesanCriticalFlag,
      validitas: validitas,
      narasiEksekutif: narasiEksekutif,
      arketipe: arketipe,
      coreStrength: coreStrength,
      primaryBlindspot: primaryBlindspot,
      profileSpread: profileSpread,
      rawScores: rawScores,
      dimensionPercentages: dimensionPercentages,
      dimensionLevels: dimensionLevels,
      dimensionRows: dimensionRows,
      dimensionDetails: dimensionDetails,
      uCurveForecast: uCurveForecast,
      roadmapPersonal: roadmapPersonal,
      panduanOrangTua: panduanOrangTua,
      intensitasPendampingan: intensitas,
      prosedurKonselor: prosedurKonselor,
      catatanKlinis: catatanKlinis,
      penanggungJawab: penanggungJawab
    };
  },

  /**
   * Menyusun Payload dan Mengirimkan Hasil Rekap ke Google Sheets via GAS.
   * Dilengkapi pengaman anti-duplikasi agar refresh halaman tidak mengirim baris ganda.
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const kodeAkses = (userSession && (userSession.kode_akses || userSession.kode_kegiatan)) || "ANON";
    const dedupKey = `pats_gas_sent_KS4_${kodeAkses}_${evaluationResult.grandRawScore}`;

    try {
      if (typeof sessionStorage !== "undefined" && sessionStorage.getItem(dedupKey) === "1") {
        console.log("Sistem Rekap: Data KS4 untuk sesi ini sudah tercatat sebelumnya (skip duplikat).");
        return;
      }
    } catch (e) {
      // Abaikan jika sessionStorage tidak tersedia
    }

    const skorMentahStr = Object.entries(evaluationResult.rawScores)
      .map(([kat, val]) => `${kat}: ${val}`)
      .join(", ");

    const indeksDimensiStr = Object.entries(evaluationResult.dimensionPercentages)
      .map(([kat, val]) => `${kat}: ${val}%`)
      .join(", ");

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, '0') + "-" +
      String(now.getDate()).padStart(2, '0') + " " +
      String(now.getHours()).padStart(2, '0') + ":" +
      String(now.getMinutes()).padStart(2, '0') + ":" +
      String(now.getSeconds()).padStart(2, '0');

    const arketipeNama = (evaluationResult.arketipe && evaluationResult.arketipe.nama_arketipe)
      ? ` | ${evaluationResult.arketipe.nama_arketipe}`
      : "";
    const validitasNote = (evaluationResult.validitas && evaluationResult.validitas.kode !== "VALID_KONSISTEN")
      ? ` [${evaluationResult.validitas.kode}]`
      : "";

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: (userSession && (userSession.kode_akses || userSession.kode_kegiatan)) || "-",
      nama_lengkap: (userSession && userSession.nama_lengkap) || "-",
      asal_instansi: (userSession && userSession.asal_instansi) || "Khusus",
      daerah: userSession
        ? (`${userSession.asal_kabupaten || ''}, ${userSession.asal_provinsi || ''}`.replace(/^,\s*|\s*,\s*$/g, '') || userSession.asal_daerah || "Umum")
        : "Umum",
      kode_modul: "KS4",
      skor_mentah: `RS Total: ${evaluationResult.grandRawScore} | (${skorMentahStr})`,
      standard_score: `Adaptability Index: ${evaluationResult.adaptabilityIndex}% | (${indeksDimensiStr})`,
      kategori_hasil: `${evaluationResult.matchedNorm.kategori}${arketipeNama}${evaluationResult.isCritical ? ' [CRITICAL FLAG]' : ''}${validitasNote}`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      await fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      try {
        if (typeof sessionStorage !== "undefined") {
          sessionStorage.setItem(dedupKey, "1");
        }
      } catch (e) {
        // Abaikan jika storage penuh
      }

      console.log("Sistem Rekap: Data KS4 (AOISRI v2.0) berhasil terkirim ke Spreadsheet.");
    } catch (error) {
      console.error("Sistem Rekap Error KS4:", error);
    }
  }
};
