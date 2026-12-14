/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KS10: APACA Learning Technique Inventory (LTE)
   Versi 2.0 - Comprehensive Clinical Insight & Automated Rekap System
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KS10_Scoring = {
  /**
   * Mengevaluasi seluruh respons peserta dan menghasilkan paket diagnostik lengkap:
   * - Validitas & Konsistensi Profil
   * - Learning Effectiveness Index (LEI) Global Terbobot
   * - 4 Pilar Kognitif & Rasio Input vs. Output
   * - Arketipe Pembelajar + Panduan Orang Tua/Guru/Mentor
   * - Deteksi Lintas Dimensi (Cognitive Blind Spots)
   * - Top 5 Kekuatan & Bottom 3 Area Prioritas (terkaya konteks taktis)
   * - Bedah Klinis 8 Dimensi & 29 Sub-Dimensi Dinamis (3 Level)
   * - Resep Strategi 3 Jenis Mata Pelajaran
   * - Roadmap Transformasi 30 Hari & Printable Habit Tracker
   * - Protokol Coaching Remediasi & Matriks Intervensi
   */
  evaluate(answers, soalData, rubrikData) {
    const safeAnswers = answers || {};
    const safeRubrik = rubrikData || {};

    // 1. Validation Check (Careless / Rapid Responding)
    const answerValues = Object.values(safeAnswers);
    const totalAnswered = answerValues.length;
    const uniqueAnswers = new Set(answerValues.map(v => String(v)));
    if (totalAnswered >= 120 && uniqueAnswers.size === 1) {
      return {
        isInvalid: true,
        message: "Flag: INVALID - CARELESS RESPONDING (Jawaban terdeteksi seragam pada seluruh 120 butir soal)."
      };
    }

    const dimScores = {};
    const dimCounts = {};
    const subScores = {};
    const subCounts = {};
    const subToDimMap = {};

    // 2. Akumulasi Skor Mentah
    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        const val = Number(safeAnswers[q.id]) || 1; // Likert 1..4 (TP=1, J=2, S=3, SS=4)

        if (q.dimensi) {
          if (!dimScores[q.dimensi]) {
            dimScores[q.dimensi] = 0;
            dimCounts[q.dimensi] = 0;
          }
          dimScores[q.dimensi] += val;
          dimCounts[q.dimensi] += 1;
        }

        if (q.sub_dimensi) {
          if (!subScores[q.sub_dimensi]) {
            subScores[q.sub_dimensi] = 0;
            subCounts[q.sub_dimensi] = 0;
          }
          subScores[q.sub_dimensi] += val;
          subCounts[q.sub_dimensi] += 1;
          if (q.dimensi && !subToDimMap[q.sub_dimensi]) {
            subToDimMap[q.sub_dimensi] = q.dimensi;
          }
        }
      });
    }

    // Helper: Konversi Persentase ke Kategori Norma & Warna
    function classifyPercentage(pct) {
      const safePct = Math.max(0, Math.min(100, Math.round(pct)));
      let category = "Sangat Rendah (Absent)";
      let shortCategory = "Sangat Rendah";
      let color = "#ef4444"; // Merah
      let levelKey = "rendah"; // tinggi | sedang | rendah

      if (safePct >= 81) {
        category = "Sangat Tinggi (Mastery)";
        shortCategory = "Sangat Tinggi";
        color = "#059669"; // Hijau Tua
        levelKey = "tinggi";
      } else if (safePct >= 61) {
        category = "Tinggi (Active)";
        shortCategory = "Tinggi";
        color = "#0284c7"; // Biru
        levelKey = "tinggi";
      } else if (safePct >= 41) {
        category = "Sedang (Emerging)";
        shortCategory = "Sedang";
        color = "#d97706"; // Kuning/Amber
        levelKey = "sedang";
      } else if (safePct >= 21) {
        category = "Rendah (Underused)";
        shortCategory = "Rendah";
        color = "#f97316"; // Oranye
        levelKey = "rendah";
      }

      return { percentage: safePct, category, shortCategory, color, levelKey };
    }

    // Helper: Konversi Skor Mentah ke Persentase & Kategori Norma
    function getCategoryAndPct(rs, count) {
      const safeCount = count > 0 ? count : 1;
      const minScore = safeCount * 1;
      const maxScore = safeCount * 4;
      const range = maxScore - minScore;
      const pct = range > 0 ? ((rs - minScore) / range) * 100 : 0;
      const classified = classifyPercentage(pct);

      return {
        ...classified,
        rs,
        minScore,
        maxScore
      };
    }

    // Helper: Indeks lookup cepat sub-dimensi dari rubrik.json
    const rubrikDim = safeRubrik.rubrik_dimensi || {};
    const rubrikSubLookup = {};
    for (const [dKey, dObj] of Object.entries(rubrikDim)) {
      const subs = dObj.sub_dimensi || {};
      for (const [sKey, sObj] of Object.entries(subs)) {
        rubrikSubLookup[sKey] = {
          dimensi: dKey,
          ...sObj
        };
        if (!subToDimMap[sKey]) {
          subToDimMap[sKey] = dKey;
        }
      }
    }

    // 3. Kalkulasi 8 Dimensi Utama Teknik Belajar
    const mainDimensions = [
      "Retrieval & Memory",
      "Spacing",
      "Elaborasi & Pemahaman",
      "Organisasi Informasi",
      "Reading Techniques",
      "Practice & Problem Solving",
      "Time Management",
      "Monitoring & Metakognisi"
    ];

    const dimensionResults = {};
    const chartLabels = [];
    const chartData = [];
    const chartColors = [];

    mainDimensions.forEach(dimKey => {
      const rs = dimScores[dimKey] || 0;
      const count = dimCounts[dimKey] || 1;
      const res = getCategoryAndPct(rs, count);

      dimensionResults[dimKey] = res;
      chartLabels.push(dimKey);
      chartData.push(res.percentage);
      chartColors.push(res.color);
    });

    // 4. Evaluasi Validitas & Konsistensi Profil (memanfaatkan item "Konsistensi Teknik")
    const konsistensiCount = subCounts["Konsistensi Teknik"] || 0;
    let validityPct = 100;
    let validityLevelKey = "tinggi";

    if (konsistensiCount > 0) {
      const konsistensiRes = getCategoryAndPct(subScores["Konsistensi Teknik"] || 0, konsistensiCount);
      validityPct = konsistensiRes.percentage;
      validityLevelKey = konsistensiRes.levelKey;
    }

    const validitasMap = safeRubrik.validitas_profil || {};
    const validityMeta = validitasMap[validityLevelKey] || {
      label: "Valid & Konsisten",
      warna: "#059669",
      deskripsi: "Pola respons peserta menunjukkan konsistensi internal yang baik."
    };

    const now = new Date();
    const assessmentDate = now.toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "long",
      year: "numeric"
    });
    const assessmentTime = now.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit"
    });

    const validityProfile = {
      hasConsistencyItems: konsistensiCount > 0,
      percentage: validityPct,
      levelKey: validityLevelKey,
      label: validityMeta.label,
      color: validityMeta.warna,
      deskripsi: validityMeta.deskripsi,
      totalAnswered,
      assessmentDate,
      assessmentTime
    };

    // 5. Kalkulasi Sub-Dimensi & Ekstraksi Top 5 / Bottom 3 (Diperkaya Konteks Rubrik)
    const subDimensionResults = {};
    const subListAll = [];

    for (const [subKey, rs] of Object.entries(subScores)) {
      if (subKey === "Konsistensi Teknik") continue; // Item validasi tidak masuk pemeringkatan teknik
      const count = subCounts[subKey] || 3;
      const res = getCategoryAndPct(rs, count);
      const rubrikInfo = rubrikSubLookup[subKey] || {};
      const analisisDinamis =
        (rubrikInfo.analisis_level && rubrikInfo.analisis_level[res.levelKey]) ||
        rubrikInfo.rekomendasi_taktis ||
        "-";

      const enrichedSub = {
        name: subKey,
        dimensi: subToDimMap[subKey] || rubrikInfo.dimensi || "-",
        ...res,
        deskripsi_teknik: rubrikInfo.deskripsi_teknik || "-",
        efek_kognitif: rubrikInfo.efek_kognitif || "-",
        rekomendasi_taktis: rubrikInfo.rekomendasi_taktis || "-",
        analisis_dinamis: analisisDinamis,
        leverage_kekuatan: rubrikInfo.leverage_kekuatan || rubrikInfo.rekomendasi_taktis || "-",
        dampak_jika_diabaikan: rubrikInfo.dampak_jika_diabaikan || "Potensi ketidakefisienan pada teknik belajar terkait.",
        langkah_mikro_5_menit: rubrikInfo.langkah_mikro_5_menit || rubrikInfo.rekomendasi_taktis || "-",
        kebiasaan_harian_tracker: rubrikInfo.kebiasaan_harian_tracker || `Latih teknik ${subKey} selama 5-10 menit`
      };

      subDimensionResults[subKey] = enrichedSub;
      subListAll.push(enrichedSub);
    }

    // Urutkan dari persentase tertinggi ke terendah
    subListAll.sort((a, b) => b.percentage - a.percentage);

    const top5Techniques = subListAll.slice(0, 5);
    const bottom3Techniques = subListAll.slice(-3).reverse(); // Terendah #1 dulu

    // 6. Kalkulasi Learning Effectiveness Index (LEI) Global Terbobot
    // Bobot berbasis dampak kognitif empiris (total = 1.00)
    const leiWeights = {
      "Retrieval & Memory": 0.18,
      "Spacing": 0.15,
      "Practice & Problem Solving": 0.15,
      "Elaborasi & Pemahaman": 0.14,
      "Monitoring & Metakognisi": 0.12,
      "Time Management": 0.10,
      "Organisasi Informasi": 0.08,
      "Reading Techniques": 0.08
    };

    let weightedSum = 0;
    let rawSum = 0;
    mainDimensions.forEach(dimKey => {
      const pct = dimensionResults[dimKey].percentage;
      weightedSum += pct * (leiWeights[dimKey] || 0.125);
      rawSum += pct;
    });

    const leiScore = Math.max(0, Math.min(100, Math.round(weightedSum)));
    const rawAverage = Math.round(rawSum / mainDimensions.length);
    const globalCategories = Array.isArray(safeRubrik.kategori_indeks_global)
      ? safeRubrik.kategori_indeks_global
      : [];
    const matchedGlobalCat =
      globalCategories.find(c => leiScore >= c.min && leiScore <= c.max) || {
        label: classifyPercentage(leiScore).category,
        warna: classifyPercentage(leiScore).color,
        ringkasan: "Indeks efektivitas belajar mencerminkan rata-rata terbobot dari penguasaan 8 dimensi teknik belajar."
      };

    const globalIndex = {
      percentage: leiScore,
      rawAverage,
      label: matchedGlobalCat.label,
      color: matchedGlobalCat.warna,
      ringkasan: matchedGlobalCat.ringkasan
    };

    // 7. Kalkulasi 4 Pilar Kognitif & Rasio Input vs. Output
    const pilarConfig = safeRubrik.pilar_kognitif || {};
    const pilarDefs = Array.isArray(pilarConfig.definisi) ? pilarConfig.definisi : [];
    const pillarResults = [];
    const pillarMap = {};

    pilarDefs.forEach(pDef => {
      const dims = Array.isArray(pDef.dimensi) ? pDef.dimensi : [];
      const sumPilar = dims.reduce((acc, dKey) => acc + (dimensionResults[dKey]?.percentage || 0), 0);
      const avgPilar = dims.length > 0 ? Math.round(sumPilar / dims.length) : 0;
      const classified = classifyPercentage(avgPilar);

      const pObj = {
        id: pDef.id,
        nama: pDef.nama,
        peran: pDef.peran,
        dimensi: dims,
        ...classified
      };
      pillarResults.push(pObj);
      pillarMap[pDef.id] = pObj;
    });

    const inputScore = pillarMap["input_ekstraksi"]
      ? pillarMap["input_ekstraksi"].percentage
      : Math.round((dimensionResults["Reading Techniques"].percentage + dimensionResults["Organisasi Informasi"].percentage) / 2);
    const outputScore = pillarMap["retensi_eksekusi"]
      ? pillarMap["retensi_eksekusi"].percentage
      : Math.round((dimensionResults["Retrieval & Memory"].percentage + dimensionResults["Spacing"].percentage + dimensionResults["Practice & Problem Solving"].percentage) / 3);

    const inputOutputGap = inputScore - outputScore;
    let ratioKey = "seimbang_rendah";
    if (inputScore < 45 && outputScore < 45) {
      ratioKey = "seimbang_rendah";
    } else if (inputOutputGap >= 15) {
      ratioKey = "input_dominan";
    } else if (inputOutputGap <= -15) {
      ratioKey = "output_dominan";
    } else if ((inputScore + outputScore) / 2 >= 55) {
      ratioKey = "seimbang_tinggi";
    } else {
      ratioKey = "seimbang_rendah";
    }

    const ratioMeta = (pilarConfig.rasio_input_output && pilarConfig.rasio_input_output[ratioKey]) || {
      judul: "Keseimbangan Input & Output",
      deskripsi: "Perbandingan fase penyerapan materi dengan fase pemanggilan ingatan dan eksekusi soal."
    };

    const cognitivePillars = {
      list: pillarResults,
      radarLabels: pillarResults.map(p => p.nama.replace(/^Pilar \d+:\s*/, "")),
      radarData: pillarResults.map(p => p.percentage),
      inputOutputRatio: {
        key: ratioKey,
        inputScore,
        outputScore,
        gap: inputOutputGap,
        judul: ratioMeta.judul,
        deskripsi: ratioMeta.deskripsi
      }
    };

    // 8. Penentuan Arketipe Pembelajar (Affinity Matching Model)
    const ret = dimensionResults["Retrieval & Memory"].percentage;
    const spa = dimensionResults["Spacing"].percentage;
    const ela = dimensionResults["Elaborasi & Pemahaman"].percentage;
    const org = dimensionResults["Organisasi Informasi"].percentage;
    const rea = dimensionResults["Reading Techniques"].percentage;
    const pra = dimensionResults["Practice & Problem Solving"].percentage;
    const tim = dimensionResults["Time Management"].percentage;
    const mon = dimensionResults["Monitoring & Metakognisi"].percentage;

    const minDimScore = Math.min(ret, spa, ela, org, rea, pra, tim, mon);
    const inputAvg = (org + rea) / 2;
    const regAvg = (tim + mon) / 2;
    const coreAvg = (ret + ela + org + rea + pra) / 5;

    let selectedArchetypeKey = "unstructured_explorer";

    if (leiScore >= 75 && minDimScore >= 55) {
      selectedArchetypeKey = "tactical_master";
    } else if (leiScore <= 42) {
      selectedArchetypeKey = "emerging_builder";
    } else {
      const affinityScores = {
        diligent_illusionist:
          (inputAvg - ret) + (inputAvg >= 58 ? 15 : 0) + (ret < 55 ? 18 : 0),
        adrenaline_sprinter:
          (Math.max(pra, ret) - spa) + (spa < 50 ? 22 : 0) + (tim < 55 ? 10 : 0),
        deep_thinker:
          (ela - (pra + tim) / 2) + (ela >= 60 ? 15 : 0) + (pra < 60 ? 12 : 0),
        rote_memorizer:
          (ret - ela) + (ret >= 58 ? 15 : 0) + (ela < 55 ? 15 : 0),
        unstructured_explorer:
          (coreAvg - regAvg) + (regAvg < 55 ? 18 : 0)
      };

      const sortedAffinities = Object.entries(affinityScores).sort((a, b) => b[1] - a[1]);
      const [bestKey, bestScore] = sortedAffinities[0];

      if (leiScore >= 70 && bestScore < 18) {
        selectedArchetypeKey = "tactical_master";
      } else {
        selectedArchetypeKey = bestKey;
      }
    }

    const arketipeMap = safeRubrik.arketipe_pembelajar || {};
    const archetypeData = arketipeMap[selectedArchetypeKey] || {
      nama: "Pembelajar Berkembang",
      julukan: "Profil Belajar Dinamis",
      ringkasan_eksekutif: "Peserta memiliki kombinasi kekuatan dan area pengembangan belajar yang unik.",
      narasi_psikolog: "-",
      kekuatan_khas: "-",
      rem_tangan_utama: "-",
      potensi_lonjakan: "-",
      panduan_pendamping: { lakukan: [], hindari: [] }
    };

    const archetype = {
      id: selectedArchetypeKey,
      ...archetypeData
    };

    // 9. Deteksi Lintas Dimensi: Cognitive Blind Spots
    const blindSpotBank = Array.isArray(safeRubrik.blind_spots) ? safeRubrik.blind_spots : [];
    const bsById = {};
    blindSpotBank.forEach(bs => {
      bsById[bs.id] = bs;
    });

    const detectedBlindSpots = [];
    function pushBlindSpot(id, priorityScore, triggerDetail) {
      if (bsById[id]) {
        detectedBlindSpots.push({
          ...bsById[id],
          priorityScore,
          triggerDetail
        });
      }
    }

    // Cek 6 Pola Blind Spot
    if ((inputAvg >= 55 && ret < 60 && (inputAvg - ret) >= 12) || (inputAvg >= 60 && ret < 55)) {
      pushBlindSpot(
        "illusion_of_competence",
        100 + (inputAvg - ret),
        `Pilar Input (${Math.round(inputAvg)}%) jauh melampaui Retrieval & Memory (${ret}%)`
      );
    }

    if (spa < 50) {
      pushBlindSpot(
        "cramming_syndrome",
        95 + (50 - spa),
        `Skor Spacing berada di ${spa}% (di bawah ambang aman 50%)`
      );
    }

    if (mon < 50) {
      pushBlindSpot(
        "metacognitive_blindness",
        90 + (50 - mon),
        `Skor Monitoring & Metakognisi berada di ${mon}% (di bawah ambang 50%)`
      );
    }

    if (ret >= 55 && ela < 55 && (ret - ela) >= 12) {
      pushBlindSpot(
        "rote_learning_trap",
        85 + (ret - ela),
        `Retrieval (${ret}%) kuat, namun Elaborasi & Pemahaman (${ela}%) tertinggal`
      );
    }

    if (ela >= 55 && pra < 55 && (ela - pra) >= 12) {
      pushBlindSpot(
        "execution_gap",
        80 + (ela - pra),
        `Elaborasi konsep (${ela}%) baik, namun Practice & Problem Solving (${pra}%) masih rendah`
      );
    }

    if (tim < 50 && (ret + pra + org + rea) / 4 >= 48) {
      pushBlindSpot(
        "cognitive_burnout_risk",
        75 + (50 - tim),
        `Aktivitas belajar cukup tinggi, tetapi Time Management (${tim}%) belum terkelola`
      );
    }

    // Urutkan berdasarkan urgensi tertinggi & ambil maksimal 4 paling relevan
    detectedBlindSpots.sort((a, b) => b.priorityScore - a.priorityScore);
    const activeBlindSpots = detectedBlindSpots.slice(0, 4);

    // 10. Bedah Klinis 8 Dimensi & 29 Sub-Dimensi (Pre-assembled untuk Rendering Bersih)
    const detailedDimensions = mainDimensions.map(dimKey => {
      const dimRes = dimensionResults[dimKey];
      const dimInfo = rubrikDim[dimKey] || {};
      const subRubrikMap = dimInfo.sub_dimensi || {};

      const subItems = Object.entries(subRubrikMap).map(([subKey, subInfo]) => {
        const computed = subDimensionResults[subKey];
        if (computed) return computed;

        // Fallback jika sub-dimensi ada di rubrik namun tidak ada item soalnya
        const fallbackRes = classifyPercentage(0);
        return {
          name: subKey,
          dimensi: dimKey,
          ...fallbackRes,
          deskripsi_teknik: subInfo.deskripsi_teknik || "-",
          efek_kognitif: subInfo.efek_kognitif || "-",
          rekomendasi_taktis: subInfo.rekomendasi_taktis || "-",
          analisis_dinamis: (subInfo.analisis_level && subInfo.analisis_level[fallbackRes.levelKey]) || subInfo.rekomendasi_taktis || "-",
          leverage_kekuatan: subInfo.leverage_kekuatan || "-",
          dampak_jika_diabaikan: subInfo.dampak_jika_diabaikan || "-",
          langkah_mikro_5_menit: subInfo.langkah_mikro_5_menit || "-",
          kebiasaan_harian_tracker: subInfo.kebiasaan_harian_tracker || "-"
        };
      });

      const sortedSubs = [...subItems].sort((a, b) => b.percentage - a.percentage);
      const strongestSub = sortedSubs[0] || null;
      const weakestSub = sortedSubs[sortedSubs.length - 1] || null;

      return {
        key: dimKey,
        ...dimRes,
        deskripsi: dimInfo.deskripsi || "",
        interpretasiDimensi:
          (dimInfo.interpretasi_dimensi && dimInfo.interpretasi_dimensi[dimRes.levelKey]) ||
          dimInfo.deskripsi ||
          "",
        strongestSub,
        weakestSub,
        subDimensions: subItems
      };
    });

    // 11. Resep Strategi Berdasarkan 3 Jenis Mata Pelajaran
    const resepBank = Array.isArray(safeRubrik.resep_mata_pelajaran)
      ? safeRubrik.resep_mata_pelajaran
      : [];

    const subjectRecipes = resepBank.map(item => {
      const keySubs = Array.isArray(item.sub_dimensi_kunci) ? item.sub_dimensi_kunci : [];
      const subScoresList = keySubs
        .map(sName => subDimensionResults[sName])
        .filter(Boolean);

      const avgSubject =
        subScoresList.length > 0
          ? Math.round(subScoresList.reduce((acc, s) => acc + s.percentage, 0) / subScoresList.length)
          : leiScore;

      const classified = classifyPercentage(avgSubject);
      const sortedSubScores = [...subScoresList].sort((a, b) => b.percentage - a.percentage);

      return {
        id: item.id,
        nama: item.nama,
        contoh_mapel: item.contoh_mapel,
        ...classified,
        deskripsi_status:
          (item.deskripsi_status && item.deskripsi_status[classified.levelKey]) || "-",
        kombinasi_teknik_rekomendasi: item.kombinasi_teknik_rekomendasi || "-",
        kesalahan_umum: item.kesalahan_umum || "-",
        modal_terkuat: sortedSubScores[0] || null,
        titik_penguatan: sortedSubScores[sortedSubScores.length - 1] || null
      };
    });

    // 12. Roadmap Transformasi 30 Hari & Printable Habit Tracker (Personal dari Bottom 3)
    const roadmapTpl = safeRubrik.roadmap_30_hari_template || {};
    const mingguTpl = Array.isArray(roadmapTpl.minggu) ? roadmapTpl.minggu : [];

    const b1 = bottom3Techniques[0];
    const b2 = bottom3Techniques[1];
    const b3 = bottom3Techniques[2];
    const t1 = top5Techniques[0];
    const primaryBlindSpot = activeBlindSpots[0];

    const roadmapWeeks = mingguTpl.map(m => {
      let aksiKonkret = m.fokus_peran;
      let teknikTarget = "-";

      if (m.nomor === 1 && b1) {
        teknikTarget = `${b1.name} (${b1.percentage}%)`;
        aksiKonkret = `Fokus utama membangun kebiasaan ${b1.name}: ${b1.langkah_mikro_5_menit}`;
      } else if (m.nomor === 2 && b2) {
        teknikTarget = `${b2.name} (${b2.percentage}%)`;
        aksiKonkret = `Tambahkan teknik ${b2.name}: ${b2.langkah_mikro_5_menit}` +
          (primaryBlindSpot ? ` Sekaligus terapkan koreksi cepat "${primaryBlindSpot.nama}": ${primaryBlindSpot.koreksi_cepat}` : "");
      } else if (m.nomor === 3 && b3) {
        teknikTarget = `${b3.name} (${b3.percentage}%) + ${t1 ? t1.name : "Teknik Utama"}`;
        aksiKonkret = `Latih ${b3.name} (${b3.langkah_mikro_5_menit}) lalu gabungkan dengan senjata terkuatmu${t1 ? ` (${t1.name})` : ""}.`;
      } else if (m.nomor === 4) {
        teknikTarget = "Error Log & Mini Exam Simulation";
        aksiKonkret = "Lakukan 2x mini-simulasi ujian berdurasi 15-20 menit tanpa membuka buku menggunakan timer, lalu evaluasi semua jawaban salah ke dalam buku Error Log untuk membandingkan kemajuan dibanding Minggu 1.";
      }

      return {
        nomor: m.nomor,
        judul: m.judul,
        teknikTarget,
        aksiKonkret,
        targetKeberhasilan: m.target_keberhasilan
      };
    });

    const habitTrackerItems = bottom3Techniques.map((t, idx) => ({
      nomor: idx + 1,
      teknik: t.name,
      skorSaatIni: t.percentage,
      kebiasaanHarian: t.kebiasaan_harian_tracker
    }));

    const roadmap30Days = {
      pengantar: roadmapTpl.pengantar || "",
      weeks: roadmapWeeks,
      habitTrackerItems
    };

    // 13. Evaluasi Protokol Coaching Remediasi & Matriks Intervensi
    const retrievalPct = dimensionResults["Retrieval & Memory"].percentage;
    const spacingPct = dimensionResults["Spacing"].percentage;

    const needRetrievalCoaching = retrievalPct < 60;
    const needSpacingCoaching = spacingPct < 50;

    const matriksBank =
      (safeRubrik.protokol_coaching_remediasi && safeRubrik.protokol_coaching_remediasi.matriks_intervensi) || {};

    let interventionKey = "akselerasi";
    if (needRetrievalCoaching || needSpacingCoaching || leiScore < 50) {
      interventionKey = "darurat";
    } else if (activeBlindSpots.length > 0 || leiScore < 72) {
      interventionKey = "penguatan";
    }

    const interventionMatrix = {
      key: interventionKey,
      ...(matriksBank[interventionKey] || {
        level: "Rekomendasi Pengembangan",
        warna: "#0284c7",
        kriteria: "-",
        agenda_sesi: []
      })
    };

    return {
      isInvalid: false,
      // Field kompatibel versi lama
      dimensionResults,
      subDimensionResults,
      chartLabels,
      chartData,
      chartColors,
      top5Techniques,
      bottom3Techniques,
      coachingFlags: {
        needRetrievalCoaching,
        needSpacingCoaching,
        retrievalPct,
        spacingPct
      },
      // Field analisa mendalam versi 2.0
      validityProfile,
      globalIndex,
      cognitivePillars,
      archetype,
      detectedBlindSpots: activeBlindSpots,
      detailedDimensions,
      subjectRecipes,
      roadmap30Days,
      interventionMatrix
    };
  },

  /**
   * Menyusun Payload Rekap ke Google Sheets (Struktur kolom tetap sinkron 100% dengan GAS)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const top5Str = evaluationResult.top5Techniques.map(t => `${t.name}: ${t.percentage}%`).join(", ");
    const dimStr = Object.entries(evaluationResult.dimensionResults).map(([d, r]) => `${d}: ${r.percentage}%`).join(" | ");

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, "0") + "-" +
      String(now.getDate()).padStart(2, "0") + " " +
      String(now.getHours()).padStart(2, "0") + ":" +
      String(now.getMinutes()).padStart(2, "0") + ":" +
      String(now.getSeconds()).padStart(2, "0");

    const statusRemediasi =
      (evaluationResult.coachingFlags.needRetrievalCoaching || evaluationResult.coachingFlags.needSpacingCoaching)
        ? "Perlu Coaching Remediasi"
        : "Repertoar Terbentuk";

    const leiPct = evaluationResult.globalIndex ? evaluationResult.globalIndex.percentage : "-";
    const arketipeNama = evaluationResult.archetype ? evaluationResult.archetype.nama : "-";

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession.kode_akses || "-",
      nama_lengkap: userSession.nama_lengkap || "-",
      asal_instansi: userSession.asal_instansi || "Sekolah / Perguruan Tinggi",
      daerah: `${userSession.asal_kabupaten || ""}, ${userSession.asal_provinsi || ""}`.replace(/^,\s*|\s*,\s*$/g, "") || "Umum",
      kode_modul: "KS10",
      skor_mentah: `LEI: ${leiPct}% | Top 5: ${top5Str}`,
      standard_score: dimStr,
      kategori_hasil: `${statusRemediasi} | ${arketipeNama}`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap KS10 v2.0: Data pengerjaan LTE berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KS10:", error);
    }
  }
};
