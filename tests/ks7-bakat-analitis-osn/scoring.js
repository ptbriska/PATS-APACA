/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KS7: OSN Screen Test (OST) v2.0
   Terintegrasi penuh dengan rubrik.json (Comprehensive Insight Edition)
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KS7_Scoring = {
  /**
   * Fungsi Utama: Menghitung skor & mengekstrak seluruh insight diagnostik KS7
   */
  evaluate(answers, soalData, rubrikData) {
    const safeAnswers = answers || {};
    const safeRubrik = rubrikData || {};
    const metaConfig = safeRubrik.informasi_metodologis || {};
    const skalaConfig = metaConfig.skala_skor_parameter || {
      min: 1.0,
      max: 5.0,
      ambang_tinggi: 3.8,
      ambang_sedang: 2.5
    };

    const ambangTinggi = Number(skalaConfig.ambang_tinggi) || 3.8;
    const ambangSedang = Number(skalaConfig.ambang_sedang) || 2.5;
    const maxSkalaParam = Number(skalaConfig.max) || 5.0;
    const ambangSelisihKonsistensi = Number(metaConfig.ambang_konsistensi_selisih_maks) || 1.5;

    // 1. Invariance Response Check (Flag: Invalid Response pada 30 item)
    const answerValues = Object.values(safeAnswers);
    const totalAnswered = answerValues.length;
    const uniqueAnswers = new Set(answerValues.map(v => Number(v)));

    if (totalAnswered >= 30 && uniqueAnswers.size === 1) {
      return {
        isInvalid: true,
        message: "Flag: Invalid Response. Jawaban terdeteksi seragam pada seluruh 30 butir soal sehingga profil psikometri tidak dapat dianalisis secara valid."
      };
    }

    // 2. Pengelompokan Butir Soal Silang per Parameter (P01 - P15)
    const paramRawItems = {};
    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        const rawVal = Number(safeAnswers[q.id]);
        const ansVal = !isNaN(rawVal) && rawVal > 0 ? rawVal : 1;
        if (!paramRawItems[q.kategori]) {
          paramRawItems[q.kategori] = [];
        }
        paramRawItems[q.kategori].push(ansVal);
      });
    }

    // 3. Perhitungan Skor Parameter (Pk), Level Dinamis, & Audit Konsistensi Item Silang
    const parameterScores = {};
    const parameterDetails = {};
    const parameterList = [];
    const rubrikParamDict = safeRubrik.rubrik_parameter || {};

    let sumPk = 0;
    let inconsistentPairCount = 0;
    let totalPairDiff = 0;
    let measuredPairCount = 0;
    const inconsistentParams = [];

    for (let i = 1; i <= 15; i++) {
      const pCode = `P${String(i).padStart(2, '0')}`;
      const items = Array.isArray(paramRawItems[pCode]) && paramRawItems[pCode].length > 0
        ? paramRawItems[pCode]
        : [1, 1];

      // Perhitungan rata-rata aman dari NaN meskipun jumlah item tidak persis 2
      const itemSum = items.reduce((acc, val) => acc + val, 0);
      const pk = itemSum / items.length;

      parameterScores[pCode] = pk;
      sumPk += pk;

      // Cek selisih antarbutir soal silang (Item A vs Item B)
      let pairDiff = 0;
      if (items.length >= 2) {
        pairDiff = Math.abs(items[0] - items[1]);
        totalPairDiff += pairDiff;
        measuredPairCount++;
        if (pairDiff > ambangSelisihKonsistensi) {
          inconsistentPairCount++;
          inconsistentParams.push(pCode);
        }
      }

      // Klasifikasi level parameter (tinggi / sedang / rendah)
      const level = this._classifyParamLevel(pk, ambangTinggi, ambangSedang);
      const pRubrik = rubrikParamDict[pCode] || {};
      const interpDict = pRubrik.interpretasi || {};

      const detailObj = {
        kode: pCode,
        pilar: pRubrik.pilar || "",
        nama: pRubrik.nama || pCode,
        deskripsi: pRubrik.deskripsi || "-",
        score: pk,
        maxScore: maxSkalaParam,
        percent: Math.min(100, (pk / maxSkalaParam) * 100),
        level: level,
        statusLabel: level === "tinggi" ? "Kuat" : level === "sedang" ? "Cukup" : "Titik Kritis",
        badgeColor: level === "tinggi" ? "emerald" : level === "sedang" ? "amber" : "crimson",
        interpretasiDinamis: interpDict[level] || pRubrik.deskripsi || "-",
        microHabit: pRubrik.micro_habit || "-",
        itemScores: items,
        pairDiff: pairDiff
      };

      parameterDetails[pCode] = detailObj;
      parameterList.push(detailObj);
    }

    // 4. Evaluasi Indeks Konsistensi Jawaban
    const consistencyReport = this._evaluateConsistency(
      inconsistentPairCount,
      totalPairDiff,
      measuredPairCount,
      maxSkalaParam,
      inconsistentParams,
      safeRubrik.konsistensi_jawaban || {}
    );

    // 5. Perhitungan Indeks Potensi OSN Global (SOST) = (Sum(Pk) / 75) * 100
    const maxTotalPk = 15 * maxSkalaParam; // 75
    const sostIndex = Math.min(100, Math.max(0, (sumPk / maxTotalPk) * 100));

    // 6. Penentuan Zona Keputusan & Kelayakan Global
    const normaList = safeRubrik.norma_kategorisasi_global || [];
    let matchedNorm = normaList.find(n => n.action_type === "SHOW_SAVE_BUDGET_NOTE") || {
      rentang_skor: "0,0 - 54,9",
      kategori_indeks: "KURANG POTENSIAL (Low OSN Fit)",
      status_kelayakan: "NOT RECOMMENDED",
      badge_color: "crimson",
      action_type: "SHOW_SAVE_BUDGET_NOTE",
      deskripsi_profil: "Profil karakter emosional saat ini belum selaras dengan beban pembinaan OSN.",
      rekomendasi_sistem: "TIDAK DISARANKAN UNTUK OSN / OTM TEST."
    };

    if (sostIndex >= 75.0) {
      matchedNorm = normaList.find(n => n.status_kelayakan === "RECOMMENDED FOR OTM") || matchedNorm;
    } else if (sostIndex >= 55.0) {
      matchedNorm = normaList.find(n => n.status_kelayakan === "OPTIONAL OTM") || matchedNorm;
    }

    // 7. Perhitungan & Interpretasi Dinamis 3 Pilar Utama OSN
    const pilarDict = safeRubrik.pilar_karakter_osn || {};
    const pillarDetails = this._evaluatePillars(parameterScores, pilarDict, maxSkalaParam);

    const pillarScores = {
      pilar1: pillarDetails.pilar1.score,
      pilar2: pillarDetails.pilar2.score,
      pilar3: pillarDetails.pilar3.score
    };

    // 8. Sintesis Arketipe Profil Petarung OSN (Kombinasi Level 3 Pilar)
    const matchedArchetype = this._resolveArchetype(
      pillarDetails,
      safeRubrik.arketipe_profil_osn || []
    );

    // 9. Deteksi Friksi Psikodinamika & Kontradiksi Antar-Parameter
    const detectedFrictions = this._detectFrictions(
      parameterScores,
      parameterDetails,
      ambangTinggi,
      ambangSedang,
      safeRubrik.deteksi_friksi_psikodinamika || []
    );

    // 10. Ekstraksi Top 3 Kekuatan Utama & Top 3 Titik Kritis (Red Flags)
    const sortedDesc = [...parameterList].sort((a, b) => b.score - a.score);
    const sortedAsc = [...parameterList].sort((a, b) => a.score - b.score);
    const topStrengths = sortedDesc.slice(0, 3);
    const topWeaknesses = sortedAsc.slice(0, 3);

    // 11. Proyeksi Perilaku Nyata (Simulasi Ruang Ujian & Gaya Belajar)
    const fieldProjections = this._evaluateFieldProjections(
      parameterScores,
      ambangTinggi,
      ambangSedang,
      safeRubrik.proyeksi_perilaku_lapangan || {}
    );

    // 12. Sinyal Awal Kecenderungan Rumpun Sains / Jalur Alternatif Non-OSN
    const clusterSignal = this._evaluateClusterSignal(
      parameterScores,
      matchedNorm.status_kelayakan,
      safeRubrik.sinyal_kecenderungan_rumpun || {}
    );

    // 13. Panduan Intervensi 3 Pihak & Peta Jalan 30 Hari
    const interventionPlan = this._buildInterventionPlan(
      matchedNorm.status_kelayakan,
      safeRubrik.panduan_intervensi_3_pihak || {}
    );

    // 14. Ringkasan Eksekutif Cepat (Executive Snapshot)
    const pillarArray = [pillarDetails.pilar1, pillarDetails.pilar2, pillarDetails.pilar3];
    const sortedPillars = [...pillarArray].sort((a, b) => b.score - a.score);

    const executiveSnapshot = {
      arketipeNama: matchedArchetype.nama,
      pilarTerkuat: {
        nama: sortedPillars[0].nama_singkat,
        score: sortedPillars[0].score
      },
      fokusPerbaikan: {
        nama: sortedPillars[sortedPillars.length - 1].nama_singkat,
        score: sortedPillars[sortedPillars.length - 1].score
      },
      sinyalRumpunLabel: clusterSignal.label,
      konsistensiLabel: consistencyReport.label
    };

    // 15. Metadata Laporan & Penanggung Jawab
    const assessmentMeta = {
      penanggungJawab: safeRubrik.penanggung_jawab_asesmen || {
        nama_psikolog: "Tim Asesmen APACA",
        nomor_sipp: "-",
        instansi_pelaksana: "APACA Consulting",
        catatan_metodologis: ""
      },
      benchmarkIdealPersen: Number(metaConfig.benchmark_ideal_persen) || 75.0,
      skalaMax: maxSkalaParam,
      tanggalCetak: this._formatIndonesianDate(new Date())
    };

    return {
      isInvalid: false,
      // Properti Inti (Backward-Compatible dengan sendRekapToGAS)
      parameterScores: parameterScores,
      sumPk: sumPk,
      sostIndex: sostIndex,
      matchedNorm: matchedNorm,
      pillarScores: pillarScores,
      // Properti Diagnostik Mendalam v2.0
      parameterDetails: parameterDetails,
      parameterList: parameterList,
      pillarDetails: pillarDetails,
      consistencyReport: consistencyReport,
      matchedArchetype: matchedArchetype,
      detectedFrictions: detectedFrictions,
      topStrengths: topStrengths,
      topWeaknesses: topWeaknesses,
      fieldProjections: fieldProjections,
      clusterSignal: clusterSignal,
      interventionPlan: interventionPlan,
      executiveSnapshot: executiveSnapshot,
      assessmentMeta: assessmentMeta
    };
  },

  /**
   * Klasifikasi Level Parameter (Skala 1.0 - 5.0)
   */
  _classifyParamLevel(score, ambangTinggi, ambangSedang) {
    if (score >= ambangTinggi) return "tinggi";
    if (score >= ambangSedang) return "sedang";
    return "rendah";
  },

  /**
   * Klasifikasi Level Pilar (Persentase 0 - 100%)
   */
  _classifyPillarLevel(pct) {
    if (pct >= 75.0) return "tinggi";
    if (pct >= 50.0) return "sedang";
    return "rendah";
  },

  /**
   * Evaluasi Indeks Konsistensi Antar-Soal Silang
   */
  _evaluateConsistency(inconsistentCount, totalDiff, pairCount, maxSkala, inconsistentParams, konsistensiDict) {
    const maxPossibleDiff = Math.max(1, pairCount * (maxSkala - 1));
    const consistencyPct = Math.max(0, Math.min(100, (1 - (totalDiff / maxPossibleDiff)) * 100));

    let key = "sangat_konsisten";
    if (inconsistentCount >= 3 || consistencyPct < 68) {
      key = "perlu_verifikasi";
    } else if (inconsistentCount >= 1 || consistencyPct < 84) {
      key = "cukup_konsisten";
    }

    const template = konsistensiDict[key] || {
      label: "Sangat Konsisten",
      badge: "emerald",
      deskripsi: "Pola jawaban konsisten di seluruh pasangan butir soal."
    };

    return {
      kode: key,
      label: template.label,
      badge: template.badge,
      deskripsi: template.deskripsi,
      consistencyPct: consistencyPct,
      inconsistentPairCount: inconsistentCount,
      inconsistentParams: inconsistentParams
    };
  },

  /**
   * Perhitungan & Interpretasi Dinamis 3 Pilar Karakter OSN
   */
  _evaluatePillars(parameterScores, pilarDict, maxSkalaParam) {
    const definitions = [
      {
        key: "pilar1",
        rubrikKey: "Pilar_1_Ketahanan_Emosional",
        defaultNama: "Pilar Ketahanan Emosional & Mental (Emotio-Resilience)",
        defaultSingkat: "Ketahanan Emosional",
        defaultParams: ["P01", "P02", "P12", "P15"]
      },
      {
        key: "pilar2",
        rubrikKey: "Pilar_2_Inisiatif_Kedisiplinan",
        defaultNama: "Pilar Inisiatif & Kedisiplinan Mandiri (Autonomous Drive)",
        defaultSingkat: "Inisiatif & Kedisiplinan",
        defaultParams: ["P04", "P05", "P06", "P11", "P14"]
      },
      {
        key: "pilar3",
        rubrikKey: "Pilar_3_Kapasitas_Kognitif_Adaptasi",
        defaultNama: "Pilar Kapasitas Kognitif & Adaptasi (Cognitive Agility)",
        defaultSingkat: "Kapasitas Kognitif & Adaptasi",
        defaultParams: ["P03", "P07", "P08", "P09", "P10", "P13"]
      }
    ];

    const result = {};

    definitions.forEach(def => {
      const rubrikItem = pilarDict[def.rubrikKey] || {};
      const params = Array.isArray(rubrikItem.parameter_terkait) && rubrikItem.parameter_terkait.length > 0
        ? rubrikItem.parameter_terkait
        : def.defaultParams;

      const maxSum = Number(rubrikItem.skor_maksimal_akumulasi) || (params.length * maxSkalaParam);
      const rawSum = params.reduce((acc, pCode) => acc + (parameterScores[pCode] || 1), 0);
      const pct = Math.min(100, Math.max(0, (rawSum / maxSum) * 100));
      const level = this._classifyPillarLevel(pct);

      const levelDict = rubrikItem.interpretasi_level || {};
      const levelInfo = levelDict[level] || {
        status: level === "tinggi" ? "Zona Kuat" : level === "sedang" ? "Zona Transisi" : "Zona Rentan",
        badge: level === "tinggi" ? "emerald" : level === "sedang" ? "amber" : "crimson",
        analisis: rubrikItem.deskripsi || "-",
        implikasi_osn: "-"
      };

      result[def.key] = {
        kode_pilar: def.key,
        rubrikKey: def.rubrikKey,
        nama_pilar: rubrikItem.nama_pilar || def.defaultNama,
        nama_singkat: rubrikItem.nama_singkat || def.defaultSingkat,
        parameter_terkait: params,
        deskripsi: rubrikItem.deskripsi || "-",
        score: pct,
        level: level,
        status: levelInfo.status,
        badge: levelInfo.badge,
        analisis: levelInfo.analisis,
        implikasi_osn: levelInfo.implikasi_osn
      };
    });

    return result;
  },

  /**
   * Pemetaan Exhaustive 27 Kombinasi (Pilar 1 x Pilar 2 x Pilar 3) ke 8 Arketipe OSN
   */
  _resolveArchetype(pillarDetails, archetypeList) {
    const p1 = pillarDetails.pilar1.level; // tinggi | sedang | rendah
    const p2 = pillarDetails.pilar2.level;
    const p3 = pillarDetails.pilar3.level;

    let targetCode = "ARK_08";

    if (p1 === "tinggi" && p2 === "tinggi" && p3 === "tinggi") {
      targetCode = "ARK_01"; // The Complete Contender
    } else if (p1 === "rendah" && p3 === "tinggi" && (p2 === "tinggi" || p2 === "sedang")) {
      targetCode = "ARK_02"; // The Fragile Genius
    } else if ((p1 === "tinggi" || p1 === "sedang") && p2 === "tinggi" && (p3 === "sedang" || p3 === "rendah")) {
      targetCode = "ARK_03"; // The Relentless Grinder
    } else if (p1 === "tinggi" && p2 === "rendah" && (p3 === "tinggi" || p3 === "sedang")) {
      targetCode = "ARK_04"; // The Unfocused Spark
    } else if (p1 === "rendah" && (p2 === "tinggi" || p2 === "sedang") && (p3 === "sedang" || p3 === "rendah")) {
      targetCode = "ARK_05"; // The Anxious Striver
    } else if ((p1 === "tinggi" || p1 === "sedang") && (p2 === "sedang" || p2 === "tinggi") && p3 === "tinggi") {
      targetCode = "ARK_06"; // The Steady Explorer
    } else if (p1 === "sedang" && p2 === "rendah" && (p3 === "tinggi" || p3 === "sedang")) {
      targetCode = "ARK_07"; // The Dormant Potential
    } else {
      targetCode = "ARK_08"; // The Non-Competition Learner
    }

    const found = archetypeList.find(a => a.kode === targetCode) ||
                  archetypeList.find(a => a.kode === "ARK_08");

    return found || {
      kode: targetCode,
      nama: "Profil Karakter OSN",
      gambaran: "Kombinasi kesiapan emosional, kemandirian disiplin, dan kelenturan kognitif peserta.",
      kekuatan_alami: "-",
      risiko_tersembunyi: "-"
    };
  },

  /**
   * Deteksi Friksi Psikodinamika (Kontradiksi Antar-Parameter)
   */
  _detectFrictions(parameterScores, parameterDetails, ambangTinggi, ambangSedang, frictionRules) {
    const triggered = [];

    frictionRules.forEach(rule => {
      if (rule.kondisi_tipe === "sinergi_positif") return;

      const pA = rule.parameter_a;
      const pB = rule.parameter_b;
      let scoreA = parameterScores[pA] || 1;
      const scoreB = parameterScores[pB] || 1;

      // Khusus FRK_MINAT_STAMINA, pertimbangkan minat tertinggi antara P07 (Abstrak) atau P08 (Fenomena)
      let activeParamA = pA;
      if (rule.kode === "FRK_MINAT_STAMINA") {
        const s07 = parameterScores["P07"] || 1;
        const s08 = parameterScores["P08"] || 1;
        if (s08 > s07) {
          scoreA = s08;
          activeParamA = "P08";
        }
      }

      if (rule.kondisi_tipe === "a_tinggi_b_rendah") {
        const isHighA = scoreA >= ambangTinggi || (scoreA >= 3.5 && (scoreA - scoreB) >= 1.2);
        const isLowB = scoreB < ambangSedang || (scoreB <= 2.8 && (scoreA - scoreB) >= 1.2);

        if (isHighA && isLowB) {
          triggered.push({
            kode: rule.kode,
            judul: rule.judul,
            status: rule.status || "Perlu Diperhatikan",
            badge: rule.status === "Perlu Diwaspadai" ? "crimson" : "amber",
            analisis: rule.analisis,
            paramAInfo: {
              kode: activeParamA,
              nama: parameterDetails[activeParamA]?.nama || activeParamA,
              score: scoreA
            },
            paramBInfo: {
              kode: pB,
              nama: parameterDetails[pB]?.nama || pB,
              score: scoreB
            }
          });
        }
      }
    });

    // Jika tidak ada friksi negatif, tampilkan Sinergi Positif
    if (triggered.length === 0) {
      const synergy = frictionRules.find(r => r.kondisi_tipe === "sinergi_positif");
      if (synergy) {
        triggered.push({
          kode: synergy.kode,
          judul: synergy.judul,
          status: synergy.status || "Sinergi Positif",
          badge: "emerald",
          analisis: synergy.analisis,
          paramAInfo: null,
          paramBInfo: null
        });
      }
    }

    return triggered;
  },

  /**
   * Proyeksi Perilaku Nyata di Ruang Ujian & Pola Pendampingan Belajar
   */
  _evaluateFieldProjections(parameterScores, ambangTinggi, ambangSedang, projDict) {
    // 1. Simulasi Ruang Ujian: P01 (Sabar), P12 (Soal Sulit), P15 (Kontrol Panik), P03 (Ketelitian)
    const examParams = ["P01", "P12", "P15", "P03"];
    const examAvg = examParams.reduce((acc, k) => acc + (parameterScores[k] || 1), 0) / examParams.length;
    const examLevel = this._classifyParamLevel(examAvg, ambangTinggi, ambangSedang);

    const examRubrik = projDict.simulasi_ruang_ujian || {};
    const simulasiRuangUjian = {
      judul: examRubrik.judul || "Proyeksi Perilaku di Ruang Ujian & Simulasi",
      level: examLevel,
      badge: examLevel === "tinggi" ? "emerald" : examLevel === "sedang" ? "amber" : "crimson",
      skorIndeks: examAvg,
      deskripsi: examRubrik[examLevel] || "-"
    };

    // 2. Gaya Belajar & Kebutuhan Pembimbingan: P05 (Mandiri), P10 (Kecepatan), P11 (Modul), P13 (Coachability)
    const p05 = parameterScores["P05"] || 1;
    const p10 = parameterScores["P10"] || 1;
    const p11 = parameterScores["P11"] || 1;
    const p13 = parameterScores["P13"] || 1;
    const studyAvg = (p05 + p10 + p11 + p13) / 4;

    let studyKey = "bertahap_suportif";
    let studyLabel = "Pendekatan Bertahap & Suportif";
    let studyBadge = "crimson";

    if (p05 >= 3.8 && p11 >= 3.5 && studyAvg >= 3.6) {
      studyKey = "mandiri_analitis";
      studyLabel = "Mandiri-Analitis Terarah";
      studyBadge = "emerald";
    } else if (studyAvg >= 2.6) {
      studyKey = "terbimbing_terstruktur";
      studyLabel = "Terbimbing & Terstruktur Rutin";
      studyBadge = "amber";
    }

    const studyRubrik = projDict.gaya_belajar_pembimbingan || {};
    const gayaBelajar = {
      judul: studyRubrik.judul || "Proyeksi Gaya Belajar & Kebutuhan Pendampingan",
      tipe: studyKey,
      label: studyLabel,
      badge: studyBadge,
      skorIndeks: studyAvg,
      deskripsi: studyRubrik[studyKey] || "-"
    };

    return {
      simulasiRuangUjian,
      gayaBelajar
    };
  },

  /**
   * Sinyal Awal Kecenderungan Rumpun Sains atau Jalur Alternatif Non-OSN
   */
  _evaluateClusterSignal(parameterScores, statusKelayakan, rumpunDict) {
    if (statusKelayakan === "NOT RECOMMENDED") {
      const alt = rumpunDict.alternatif_non_osn || {};
      return {
        isAlternative: true,
        kode: alt.kode || "JALUR_ALTERNATIF_NON_OSN",
        label: alt.label || "Rekomendasi Jalur Pengembangan & Prestasi Non-OSN",
        bidang_ilustrasi: alt.bidang_ilustrasi || "-",
        catatan: alt.catatan || "-"
      };
    }

    const p07 = parameterScores["P07"] || 1; // Tantangan Abstrak
    const p08 = parameterScores["P08"] || 1; // Eksplorasi Fenomena Nyata
    const diff = p07 - p08;

    let selectedKey = "seimbang_eksploratif";
    if (diff >= 0.5) {
      selectedKey = "abstrak_analitis";
    } else if (diff <= -0.5) {
      selectedKey = "empiris_observasional";
    }

    const item = rumpunDict[selectedKey] || {};
    return {
      isAlternative: false,
      kode: item.kode || selectedKey.toUpperCase(),
      label: item.label || "Kecenderungan Eksploratif",
      bidang_ilustrasi: item.bidang_ilustrasi || "-",
      catatan: item.catatan || "-",
      skorAbstrak: p07,
      skorFenomena: p08
    };
  },

  /**
   * Penyusunan Panduan Intervensi 3 Pihak & Peta Jalan 30 Hari
   */
  _buildInterventionPlan(statusKelayakan, panduanDict) {
    const roadmapDict = panduanDict.roadmap_30_hari || {};
    let roadmapKey = "not_recommended";

    if (statusKelayakan === "RECOMMENDED FOR OTM") {
      roadmapKey = "recommended";
    } else if (statusKelayakan === "OPTIONAL OTM") {
      roadmapKey = "optional";
    }

    return {
      orangTua: panduanDict.orang_tua || { judul: "Panduan untuk Orang Tua", do: [], dont: [] },
      pembinaGuru: panduanDict.pembina_guru || { judul: "Panduan untuk Pembina / Guru", do: [], dont: [] },
      roadmapKey: roadmapKey,
      roadmap30Hari: Array.isArray(roadmapDict[roadmapKey]) ? roadmapDict[roadmapKey] : []
    };
  },

  /**
   * Helper Format Tanggal Indonesia untuk Kop/Dokumen Resmi
   */
  _formatIndonesianDate(dateObj) {
    const bulan = [
      "Januari", "Februari", "Maret", "April", "Mei", "Juni",
      "Juli", "Agustus", "September", "Oktober", "November", "Desember"
    ];
    const tgl = dateObj.getDate();
    const bln = bulan[dateObj.getMonth()];
    const thn = dateObj.getFullYear();
    const jam = String(dateObj.getHours()).padStart(2, '0');
    const mnt = String(dateObj.getMinutes()).padStart(2, '0');
    return `${tgl} ${bln} ${thn}, ${jam}:${mnt} WIB`;
  },

  /**
   * Mengirimkan Hasil Rekap ke Google Sheets (Kompatibel 100% dengan skema lama)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const summaryStr = `SOST: ${evaluationResult.sostIndex.toFixed(1)}% | ${evaluationResult.matchedNorm.status_kelayakan} | ${evaluationResult.matchedArchetype?.nama || "-"}`;
    const paramStr = Object.entries(evaluationResult.parameterScores)
      .map(([p, score]) => `${p}: ${score}`)
      .join(", ");

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, '0') + "-" +
      String(now.getDate()).padStart(2, '0') + " " +
      String(now.getHours()).padStart(2, '0') + ":" +
      String(now.getMinutes()).padStart(2, '0') + ":" +
      String(now.getSeconds()).padStart(2, '0');

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession?.kode_akses || "-",
      nama_lengkap: userSession?.nama_lengkap || "-",
      asal_instansi: userSession?.asal_instansi || "Umum",
      daerah: "Umum",
      kode_modul: "KS7",
      skor_mentah: `Sum(Pk): ${evaluationResult.sumPk.toFixed(1)}`,
      standard_score: paramStr,
      kategori_hasil: summaryStr,
      raw_answers: JSON.stringify(answers || {})
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap: Data KS7 (OST) v2.0 berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KS7:", error);
    }
  }
};
