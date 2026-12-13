/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KU7: APACA Work Personality Trait Inventory (WPTI-OCEAN)
   Modul Penilaian Psikometri, Diagnostik Lintas Dimensi & Automated Rekap System
   Versi: 2.0-Executive (Sinkron dengan rubrik.json v2.0)
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KU7_Scoring = {
  // Urutan kanonik standar Big Five OCEAN
  CANONICAL_ORDER: [
    "Openness",
    "Conscientiousness",
    "Extraversion",
    "Agreeableness",
    "Neuroticism"
  ],

  /**
   * Menghitung skor mentah, T-Score, validitas respon, arketipe kombinasi Top-2,
   * dinamika lintas dimensi, serta ekstraksi narasi lengkap 5 dimensi dari rubrik.json
   * @param {object} answers - Objek jawaban { questionId: value (1..4) }
   * @param {object} soalData - Master data dari soal.json (KU7)
   * @param {object} rubrikData - Data deskripsi lengkap dari rubrik.json v2.0 (KU7)
   */
  evaluate(answers, soalData, rubrikData) {
    const safeAnswers = answers || {};
    const answerValues = Object.values(safeAnswers).map(v => Number(v));

    // 1. Hard Invariance Check (Deteksi pengisian seragam mutlak pada 50 item)
    const uniqueAnswers = new Set(answerValues);
    if (answerValues.length >= 50 && uniqueAnswers.size === 1) {
      return {
        isInvalid: true,
        message: "Flag: Invalid Response (Jawaban terdeteksi seragam mutlak pada seluruh 50 item)."
      };
    }

    // Inisialisasi akumulator per dimensi
    const rawScores = {
      Openness: 0,
      Conscientiousness: 0,
      Extraversion: 0,
      Agreeableness: 0,
      Neuroticism: 0
    };

    const itemTracking = {
      Openness: { fav: [], unfav: [], all: [] },
      Conscientiousness: { fav: [], unfav: [], all: [] },
      Extraversion: { fav: [], unfav: [], all: [] },
      Agreeableness: { fav: [], unfav: [], all: [] },
      Neuroticism: { fav: [], unfav: [], all: [] }
    };

    let extremeCount = 0;
    let totalScoredItems = 0;

    // 2. Kalkulasi Skor Mentah (RS) dengan Pembobotan Favorable & Unfavorable
    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        const rawVal = Number(safeAnswers[q.id]) || 1;
        let finalItemScore = rawVal;

        if (rawVal === 1 || rawVal === 4) {
          extremeCount++;
        }
        totalScoredItems++;

        // Item Favorable: STS=1, TS=2, S=3, SS=4
        // Item Unfavorable (Reverse-coded): STS=4, TS=3, S=2, SS=1
        const isUnfavorable = q.type === "Unfavorable";
        if (isUnfavorable) {
          finalItemScore = 5 - rawVal;
        }

        if (rawScores[q.kategori] !== undefined) {
          rawScores[q.kategori] += finalItemScore;
          itemTracking[q.kategori].all.push(finalItemScore);
          if (isUnfavorable) {
            itemTracking[q.kategori].unfav.push(finalItemScore);
          } else {
            itemTracking[q.kategori].fav.push(finalItemScore);
          }
        }
      });
    }

    // 3. Konversi RS ke T-Score (Mean = 25, SD = 5 -> T Mean = 50, SD = 10) & Level Rubrik
    const tScores = {};
    const percentages = {};
    const percentiles = {};
    const categories = {};
    const levelKeys = {};
    const consistencyPerDim = {};
    const dimensionList = [];

    this.CANONICAL_ORDER.forEach(kategori => {
      const rs = rawScores[kategori];

      // Formulasi T-Score Standar KU7
      const meanRS = 25;
      const sdRS = 5;
      const tScore = Math.round(50 + 10 * ((rs - meanRS) / sdRS));
      tScores[kategori] = tScore;

      // Persentase posisi pada spektrum skor (RS 10 - 40 -> 0% - 100%)
      const pct = Math.max(0, Math.min(100, Math.round(((rs - 10) / 30) * 100)));
      percentages[kategori] = pct;

      // Estimasi Persentil Populasi Kerja (Normal CDF dari Z-Score)
      const percentile = this._estimatePercentile(tScore);
      percentiles[kategori] = percentile;

      // Kategori Norma 5 Tingkat
      let katNorma = "Sangat Rendah";
      if (tScore >= 65) {
        katNorma = "Sangat Tinggi";
      } else if (tScore >= 55) {
        katNorma = "Tinggi";
      } else if (tScore >= 45) {
        katNorma = "Sedang";
      } else if (tScore >= 35) {
        katNorma = "Rendah";
      }
      categories[kategori] = katNorma;

      // Mapping Kunci Level rubrik.json ("tinggi" | "sedang" | "rendah")
      let lvlKey = "sedang";
      if (tScore >= 55) {
        lvlKey = "tinggi";
      } else if (tScore < 45) {
        lvlKey = "rendah";
      }
      levelKeys[kategori] = lvlKey;

      // Hitung varians internal item per dimensi (untuk indikator konsistensi & tie-breaker)
      const variance = this._calculateVariance(itemTracking[kategori].all);
      consistencyPerDim[kategori] = variance;

      dimensionList.push({
        key: kategori,
        rs: rs,
        ts: tScore,
        percentage: pct,
        percentile: percentile,
        category: katNorma,
        levelKey: lvlKey,
        variance: variance
      });
    });

    // 4. Evaluasi Soft Validity & Kualitas Pola Respon (Sinkron ke rubrikData.validitas_respon)
    const validityReport = this._evaluateResponseValidity(
      tScores,
      itemTracking,
      extremeCount,
      totalScoredItems,
      rubrikData
    );

    // 5. Pemeringkatan Dimensi dengan Tie-Breaker Konsistensi Item
    const rankedDimensions = [...dimensionList].sort((a, b) => {
      if (b.ts !== a.ts) return b.ts - a.ts;
      if (b.rs !== a.rs) return b.rs - a.rs;
      // Jika T-Score & RS kembar, dimensi dengan respon item lebih konsisten (varians lebih kecil) diprioritaskan
      if (Math.abs(a.variance - b.variance) > 0.05) return a.variance - b.variance;
      return this.CANONICAL_ORDER.indexOf(a.key) - this.CANONICAL_ORDER.indexOf(b.key);
    });

    const primaryDim = rankedDimensions[0];
    const secondaryDim = rankedDimensions[1];
    const lowestDim = rankedDimensions[rankedDimensions.length - 1];

    // 6. Resolusi Arketipe Kombinasi Top-2 Trait (Sinkron ke rubrikData.arketipe_kombinasi)
    const archetype = this._resolveArchetype(dimensionList, primaryDim, secondaryDim, rubrikData);

    // 7. Hydrate Narasi Lengkap untuk Seluruh 5 Dimensi (Sinkron ke rubrikData.rubrik_deskripsi)
    const rubrikSource = (rubrikData && rubrikData.rubrik_deskripsi) ? rubrikData.rubrik_deskripsi : {};

    const hydrateDimension = (dimObj, rankIndex) => {
      const rawDimBlock = rubrikSource[dimObj.key] || {};
      const levelBlock = (rawDimBlock.level && rawDimBlock.level[dimObj.levelKey])
        ? rawDimBlock.level[dimObj.levelKey]
        : {};

      // Penentuan Badge Status Profil yang presisi secara psikometri
      let roleBadge = "MODERAT / SEIMBANG";
      let roleBadgeType = "neutral";

      if (dimObj.key === "Neuroticism") {
        if (dimObj.ts >= 55) {
          roleBadge = "SENSITIVITAS RISIKO TINGGI";
          roleBadgeType = "warning";
        } else if (dimObj.ts < 45) {
          roleBadge = "JANGKAR RESILIENSI";
          roleBadgeType = "success";
        } else if (rankIndex === 0) {
          roleBadge = "DOMINAN UTAMA";
          roleBadgeType = "primary";
        }
      } else {
        if (rankIndex === 0) {
          roleBadge = "TRAIT UTAMA #1";
          roleBadgeType = "primary";
        } else if (rankIndex === 1 && dimObj.ts >= 50) {
          roleBadge = "TRAIT PENDUKUNG #2";
          roleBadgeType = "secondary";
        } else if (dimObj.ts >= 55) {
          roleBadge = "KEKUATAN MENONJOL";
          roleBadgeType = "success";
        } else if (dimObj.ts < 45) {
          roleBadge = "AREA PENYEIMBANG";
          roleBadgeType = "muted";
        }
      }

      return {
        key: dimObj.key,
        rank: rankIndex + 1,
        judul: rawDimBlock.judul || `Dimensi ${dimObj.key}`,
        subjudulSpektrum: rawDimBlock.subjudul_spektrum || "",
        dinamikaKontrasRendah: rawDimBlock.dinamika_kontras_rendah || "",
        rs: dimObj.rs,
        ts: dimObj.ts,
        percentage: dimObj.percentage,
        percentile: dimObj.percentile,
        category: dimObj.category,
        levelKey: dimObj.levelKey,
        roleBadge: roleBadge,
        roleBadgeType: roleBadgeType,
        // Seluruh sub-konten kaya dari level spesifik
        labelLevel: levelBlock.label_level || dimObj.category,
        ringkasanSkor: levelBlock.ringkasan_skor || "",
        deskripsiPerilaku: levelBlock.deskripsi_perilaku || "-",
        kelebihan: Array.isArray(levelBlock.kelebihan) ? levelBlock.kelebihan : [],
        potensiRisiko: Array.isArray(levelBlock.potensi_risiko) ? levelBlock.potensi_risiko : [],
        sifatPekerja: levelBlock.sifat_sebagai_pekerja || {
          gaya_eksekusi: "-",
          orientasi_tugas: "-",
          pemicu_motivasi: "-"
        },
        sifatAtasan: levelBlock.sifat_sebagai_atasan || {
          gaya_kepemimpinan: "-",
          pendekatan_tim: "-",
          potensi_risiko_pemimpin: "-"
        },
        manajemenEnergi: levelBlock.manajemen_energi || {
          pemicu_stres: "-",
          sinyal_burnout: "-",
          strategi_pemulihan: "-"
        },
        panduanKomunikasi: levelBlock.panduan_komunikasi || {
          gaya_alami: "-",
          cara_terbaik_berkomunikasi: "-",
          hindari_saat_interaksi: "-"
        },
        lingkunganKerja: levelBlock.lingkungan_kerja || {
          budaya_ideal: "-",
          red_flags_lingkungan: "-"
        },
        posisiKarir: Array.isArray(levelBlock.posisi_karir_disarankan)
          ? levelBlock.posisi_karir_disarankan
          : [],
        roadmapPengembangan: levelBlock.roadmap_pengembangan || {
          hari_1_30: "-",
          hari_31_60: "-",
          hari_61_90: "-"
        }
      };
    };

    // Urutan ranked (untuk tampilan kartu analisis prioritas) & urutan kanonik OCEAN (untuk tabel & grafik)
    const rankedInsights = rankedDimensions.map((dim, idx) => hydrateDimension(dim, idx));
    const canonicalInsights = this.CANONICAL_ORDER.map(key =>
      rankedInsights.find(item => item.key === key)
    );

    const primaryInsight = rankedInsights[0];
    const secondaryInsight = rankedInsights[1];
    const lowestInsight = rankedInsights[rankedInsights.length - 1];

    // 8. Analisis Dinamika Lintas Dimensi (Kontras Terkuat vs Terendah & Titik Fokus Pengembangan)
    const gapTScore = primaryInsight.ts - lowestInsight.ts;
    const crossTraitDynamics = {
      primary: primaryInsight,
      secondary: secondaryInsight,
      lowest: lowestInsight,
      gapTScore: gapTScore,
      hasHighContrast: gapTScore >= 15,
      penyeimbangNarasi: lowestInsight.dinamikaKontrasRendah ||
        `Dimensi ${lowestInsight.key} (T-${lowestInsight.ts}) memberikan sudut pandang pelengkap bagi kecenderungan utama Anda pada ${primaryInsight.key}.`,
      // Prioritas pengembangan diarahkan ke Neuroticism jika tinggi (>= 55), atau ke dimensi dengan skor terendah
      developmentFocus: (tScores.Neuroticism >= 55)
        ? canonicalInsights.find(d => d.key === "Neuroticism")
        : lowestInsight
    };

    // 9. Susun Baris Tabel Laporan (Urutan Kanonik O-C-E-A-N)
    const tableRows = canonicalInsights.map(item => ({
      label: item.key,
      judul: item.judul,
      categoryKey: item.key,
      rs: item.rs,
      ts: item.ts,
      percentage: item.percentage,
      percentile: item.percentile,
      category: item.category,
      levelKey: item.levelKey,
      roleBadge: item.roleBadge,
      roleBadgeType: item.roleBadgeType
    }));

    // 10. Metadata Pengesahan dari rubrik.json (Tim Asesmen APACA, SIPP: -)
    const pengesahan = (rubrikData && rubrikData.pengesahan) ? rubrikData.pengesahan : {
      penanggung_jawab: "Tim Asesmen APACA",
      nomor_sipp: "-",
      catatan_psikometri: ""
    };

    // Objek narrative backward-compatible (merujuk ke dimensi #1)
    const legacyCompatibleNarrative = {
      judul: primaryInsight.judul,
      deskripsi: primaryInsight.deskripsiPerilaku,
      kelebihan: primaryInsight.kelebihan,
      potensi_risiko: primaryInsight.potensiRisiko,
      sifat_sebagai_pekerja: primaryInsight.sifatPekerja,
      sifat_sebagai_atasan: primaryInsight.sifatAtasan,
      gaya_komunikasi: primaryInsight.panduanKomunikasi.gaya_alami,
      lingkungan_kerja_ideal: primaryInsight.lingkunganKerja.budaya_ideal,
      rekomendasi: primaryInsight.roadmapPengembangan.hari_1_30,
      posisi_karir_disarankan: primaryInsight.posisiKarir
    };

    return {
      isInvalid: false,
      rawScores: rawScores,
      tScores: tScores,
      percentages: percentages,
      percentiles: percentiles,
      categories: categories,
      levelKeys: levelKeys,
      dominantCategory: primaryInsight.key,
      dominantKey: primaryInsight.key,
      secondaryKey: secondaryInsight.key,
      lowestKey: lowestInsight.key,
      validityReport: validityReport,
      archetype: archetype,
      crossTraitDynamics: crossTraitDynamics,
      dimensionInsights: canonicalInsights, // Urutan O-C-E-A-N
      rankedInsights: rankedInsights,       // Urutan T-Score Tertinggi -> Terendah
      tableRows: tableRows,
      pengesahan: pengesahan,
      narrative: legacyCompatibleNarrative
    };
  },

  /**
   * Evaluasi kualitas & konsistensi pengisian respon peserta
   */
  _evaluateResponseValidity(tScores, itemTracking, extremeCount, totalItems, rubrikData) {
    const validDict = (rubrikData && rubrikData.validitas_respon) ? rubrikData.validitas_respon : {};

    // Hitung selisih rata-rata antara item Favorable & Unfavorable (setelah reverse score)
    let diffSum = 0;
    let dimCount = 0;
    this.CANONICAL_ORDER.forEach(dim => {
      const favArr = itemTracking[dim].fav;
      const unfavArr = itemTracking[dim].unfav;
      if (favArr.length > 0 && unfavArr.length > 0) {
        const avgFav = favArr.reduce((a, b) => a + b, 0) / favArr.length;
        const avgUnfav = unfavArr.reduce((a, b) => a + b, 0) / unfavArr.length;
        diffSum += Math.abs(avgFav - avgUnfav);
        dimCount++;
      }
    });

    const avgPolarityGap = dimCount > 0 ? diffSum / dimCount : 0;
    const consistencyIndex = Math.max(0, Math.min(100, Math.round(100 - (avgPolarityGap / 3) * 100)));
    const extremeRatio = totalItems > 0 ? Math.round((extremeCount / totalItems) * 100) : 0;

    // Cek indikasi Social Desirability / Faking Good (O, C, E, A sangat tinggi bersamaan & N sangat rendah)
    const isSocialDesirability =
      tScores.Openness >= 64 &&
      tScores.Conscientiousness >= 64 &&
      tScores.Extraversion >= 64 &&
      tScores.Agreeableness >= 64 &&
      tScores.Neuroticism <= 36;

    let selectedKey = "valid_konsisten";
    if (isSocialDesirability || consistencyIndex < 55) {
      selectedKey = "normatif_tinggi";
    } else if (extremeRatio >= 75) {
      selectedKey = "ekstrem_polarisasi";
    }

    const template = validDict[selectedKey] || {
      status: "Valid & Konsisten",
      badge_type: "success",
      deskripsi: "Pola jawaban konsisten dan dapat diinterpretasikan secara akurat."
    };

    return {
      key: selectedKey,
      status: template.status,
      badgeType: template.badge_type,
      deskripsi: template.deskripsi,
      consistencyIndex: consistencyIndex,
      extremeRatio: extremeRatio
    };
  },

  /**
   * Memilih Arketipe Kombinasi Top-2 Dimensi atau Balanced_Profile
   */
  _resolveArchetype(dimensionList, primaryDim, secondaryDim, rubrikData) {
    const arketipeDict = (rubrikData && rubrikData.arketipe_kombinasi) ? rubrikData.arketipe_kombinasi : {};

    // Jika seluruh 5 dimensi berada di rentang moderat (45 <= T < 55)
    const isAllBalanced = dimensionList.every(d => d.ts >= 45 && d.ts < 55);

    let comboKey = "Balanced_Profile";
    if (!isAllBalanced && primaryDim && secondaryDim) {
      const pair = [primaryDim.key, secondaryDim.key].sort(
        (a, b) => this.CANONICAL_ORDER.indexOf(a) - this.CANONICAL_ORDER.indexOf(b)
      );
      comboKey = `${pair[0]}_${pair[1]}`;
    }

    const selected = arketipeDict[comboKey] || arketipeDict["Balanced_Profile"] || {
      julukan: "The Adaptive Generalist",
      tagline: "Menyesuaikan gaya kerja secara luwes mengikuti tuntutan situasi.",
      ringkasan_eksekutif: "-",
      kata_kunci: ["Adaptif", "Seimbang", "Fleksibel"],
      sinergi_kekuatan: "-",
      gaya_keputusan: "-",
      jebakan_bias: "-",
      peran_tim: "-",
      gaya_konflik: "-"
    };

    return {
      comboKey: comboKey,
      primaryTrait: primaryDim ? primaryDim.key : "Openness",
      secondaryTrait: secondaryDim ? secondaryDim.key : "Conscientiousness",
      julukan: selected.julukan,
      tagline: selected.tagline,
      ringkasanEksekutif: selected.ringkasan_eksekutif,
      kataKunci: Array.isArray(selected.kata_kunci) ? selected.kata_kunci : [],
      sinergiKekuatan: selected.sinergi_kekuatan,
      gayaKeputusan: selected.gaya_keputusan,
      jebakanBias: selected.jebakan_bias,
      peranTim: selected.peran_tim,
      gayaKonflik: selected.gaya_konflik
    };
  },

  /**
   * Estimasi persentil populasi kerja dari T-Score (Mean=50, SD=10)
   */
  _estimatePercentile(tScore) {
    const z = (tScore - 50) / 10;
    // Aproksimasi fungsi distribusi kumulatif normal standar (Abramowitz & Stegun)
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const d = 0.3989423 * Math.exp((-z * z) / 2);
    const prob =
      d *
      t *
      (0.3193815 +
        t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    const cdf = z >= 0 ? 1 - prob : prob;
    return Math.max(1, Math.min(99, Math.round(cdf * 100)));
  },

  /**
   * Menghitung varians skor item dalam satu dimensi
   */
  _calculateVariance(values) {
    if (!values || values.length === 0) return 0;
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    const sqDiff = values.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0);
    return sqDiff / values.length;
  },

  /**
   * Menyusun Payload dan Mengirimkan Hasil Rekap ke Google Sheets via GAS
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const skorMentahStr = Object.entries(evaluationResult.rawScores)
      .map(([kat, val]) => `${kat}: ${val}`)
      .join(", ");

    const standardScoreStr = Object.entries(evaluationResult.tScores)
      .map(([kat, val]) => `T-${kat}: ${val}`)
      .join(", ");

    const now = new Date();
    const formattedTimestamp =
      now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, "0") + "-" +
      String(now.getDate()).padStart(2, "0") + " " +
      String(now.getHours()).padStart(2, "0") + ":" +
      String(now.getMinutes()).padStart(2, "0") + ":" +
      String(now.getSeconds()).padStart(2, "0");

    const domKey = evaluationResult.dominantCategory;
    const domCat = evaluationResult.categories[domKey] || "";
    const archetypeTitle = evaluationResult.archetype ? evaluationResult.archetype.julukan : "";

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession.kode_akses || "-",
      nama_lengkap: userSession.nama_lengkap || "-",
      asal_instansi: userSession.asal_instansi || "Umum",
      daerah: `${userSession.asal_kabupaten || ""}, ${userSession.asal_provinsi || ""}`
        .replace(/^,\s*|\s*,\s*$/g, "") || "Umum",
      kode_modul: "KU7",
      skor_mentah: skorMentahStr,
      standard_score: standardScoreStr,
      kategori_hasil: archetypeTitle
        ? `${domCat} ${domKey} | ${archetypeTitle}`
        : `${domCat} ${domKey}`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap: Data pengerjaan KU7 v2.0 berhasil terkirim ke Spreadsheet.");
    } catch (error) {
      console.error("Sistem Rekap Error KU7:", error);
    }
  }
};
