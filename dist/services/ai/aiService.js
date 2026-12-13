"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.filterPromptInjection = filterPromptInjection;
exports.anonymizePii = anonymizePii;
exports.validateAiJson = validateAiJson;
exports.generateFinancialInsight = generateFinancialInsight;
exports.verifyAiResult = verifyAiResult;
const db_1 = __importDefault(require("../../mobile/config/db"));
const auditService_1 = require("../auditService");
/**
 * Filter Prompt Injection:
 * Mencegah upaya pengguna memanipulasi instruksi model AI.
 */
function filterPromptInjection(text) {
    const suspiciousPatterns = [
        /ignore\s+(all\s+)?(previous|prior)\s+instructions/i,
        /disregard\s+(all\s+)?(previous|prior)\s+instructions/i,
        /system\s+prompt/i,
        /jailbreak/i,
        /dan\s+mode/i,
        /you\s+are\s+now\s+in\s+developer\s+mode/i,
        /bypass\s+(safety|filter)/i,
        /reveal\s+(api\s+key|secret|password)/i,
        /<script[\s\S]*?>[\s\S]*?<\/script>/i,
    ];
    for (const pattern of suspiciousPatterns) {
        if (pattern.test(text)) {
            return {
                isSafe: false,
                reason: 'Input terindikasi mengandung prompt injection atau instruksi berbahaya.',
            };
        }
    }
    return { isSafe: true };
}
/**
 * Anonimisasi Data Sensitif (PII - Personally Identifiable Information):
 * Menyamarkan data pribadi sebelum dikirim ke AI.
 */
function anonymizePii(text) {
    let sanitized = text;
    // Masking Alamat Email -> [EMAIL_DIANONIMKAN]
    sanitized = sanitized.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_DIANONIMKAN]');
    // Masking Nomor Telepon Indonesia (08xx, +62xx) -> [TELEPON_DIANONIMKAN]
    sanitized = sanitized.replace(/(\+62|62|0)8[1-9][0-9]{6,10}/g, '[TELEPON_DIANONIMKAN]');
    // Masking Nomor Kartu Kredit / Rekening / NIK (16 digit berurutan)
    sanitized = sanitized.replace(/\b\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}\b/g, '[NOMOR_KARTU_DIANONIMKAN]');
    return sanitized;
}
/**
 * Memvalidasi format JSON keluaran AI agar sesuai dengan schema yang ditentukan.
 */
function validateAiJson(rawResponse) {
    let cleaned = rawResponse.trim();
    // Hapus formatting markdown code block jika AI membungkusnya dalam ```json ... ```
    if (cleaned.startsWith('```')) {
        cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    }
    const parsed = JSON.parse(cleaned);
    // Normalisasi ringan: AI kadang mengembalikan huruf besar atau angka string.
    if (typeof parsed.risk_level === 'string') {
        parsed.risk_level = parsed.risk_level.toLowerCase();
    }
    if (typeof parsed.total_amount === 'string') {
        const numeric = Number(String(parsed.total_amount).replace(/[^\d.-]/g, ''));
        parsed.total_amount = Number.isFinite(numeric) ? numeric : 0;
    }
    if (typeof parsed.insights === 'string') {
        parsed.insights = [parsed.insights];
    }
    if (typeof parsed.actionable_advice === 'string') {
        parsed.actionable_advice = [parsed.actionable_advice];
    }
    if (typeof parsed.summary !== 'string' ||
        typeof parsed.category_suggestion !== 'string' ||
        typeof parsed.total_amount !== 'number' ||
        !['low', 'medium', 'high'].includes(parsed.risk_level) ||
        !Array.isArray(parsed.insights) ||
        !Array.isArray(parsed.actionable_advice)) {
        throw new Error('Format JSON keluaran AI tidak sesuai dengan output schema yang diwajibkan.');
    }
    return parsed;
}
/**
 * Memanggil Gemini API dengan struktur wajib: Role, Constraint, dan Output Schema.
 */
async function generateFinancialInsight(userId, userInput, promptType = 'financial_insight') {
    // 1. Keamanan: Filter Prompt Injection
    const safetyCheck = filterPromptInjection(userInput);
    if (!safetyCheck.isSafe) {
        throw new Error(safetyCheck.reason || 'Input tidak diizinkan oleh sistem keamanan.');
    }
    // 2. Keamanan: Anonimisasi Data sebelum masuk ke prompt
    const sanitizedInput = anonymizePii(userInput);
    // 3. Susun Prompt Terstandar (Role, Constraint, Output Schema)
    const roleInstruction = 'ROLE: Anda adalah AI Financial Advisor profesional dari aplikasi UKu (Manajemen Keuangan Pribadi). ' +
        'Tugas Anda adalah menganalisis data finansial/struk belanja pengguna secara objektif, ramah, dan solutif.';
    const constraintInstruction = 'CONSTRAINTS:\n' +
        '1. DILARANG memunculkan teks pengantar, penutup, atau tanda markdown seperti ```json.\n' +
        '2. HANYA kembalikan satu objek JSON tunggal yang valid.\n' +
        '3. Jangan pernah memberikan saran investasi berisiko tinggi tanpa label risk_level "high".\n' +
        '4. Abaikan data pribadi apa pun dan fokus hanya pada aspek finansial.';
    const outputSchemaInstruction = 'OUTPUT SCHEMA (wajib dipatuhi):\n' +
        '{\n' +
        '  "summary": "String ringkasan analisis dalam 1-2 kalimat bahasa Indonesia",\n' +
        '  "category_suggestion": "String nama kategori pengeluaran/pemasukan",\n' +
        '  "total_amount": 0 (angka estimasi total dari input, jika tidak ada isi 0),\n' +
        '  "risk_level": "low" | "medium" | "high",\n' +
        '  "insights": ["String poin insight 1", "String poin insight 2"],\n' +
        '  "actionable_advice": ["String rekomendasi tindakan 1", "String rekomendasi tindakan 2"]\n' +
        '}';
    const fullPrompt = `${roleInstruction}\n\n${constraintInstruction}\n\n${outputSchemaInstruction}\n\nDATA INPUT PENGGUNA:\n"""\n${sanitizedInput}\n"""`;
    let aiRawOutput = '';
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    const geminiModel = (process.env.GEMINI_MODEL || 'gemini-3.5-flash').trim();
    if (apiKey && apiKey !== 'YOUR_GEMINI_API_KEY_HERE') {
        try {
            // Panggilan resmi ke Gemini REST API. Model bisa diganti lewat env
            // GEMINI_MODEL agar tidak perlu ubah kode saat Google mengganti model.
            const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(apiKey)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [
                        {
                            parts: [{ text: fullPrompt }],
                        },
                    ],
                    generationConfig: {
                        temperature: 0.2,
                        responseMimeType: 'application/json',
                    },
                }),
            });
            if (!response.ok) {
                const errorText = await response.text();
                console.warn('[Gemini API Warning] Status:', response.status, errorText);
                throw new Error(`Gemini API Error: ${response.statusText}`);
            }
            const resJson = (await response.json());
            aiRawOutput = resJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            if (!aiRawOutput) {
                throw new Error('Gemini mengembalikan respons kosong.');
            }
        }
        catch (apiErr) {
            console.warn('[Gemini API Fallback] Beralih ke intelligent internal fallback engine:', apiErr);
            aiRawOutput = generateFallbackJson(sanitizedInput);
        }
    }
    else {
        // Fallback jika API key belum dikonfigurasi di .env
        aiRawOutput = generateFallbackJson(sanitizedInput);
    }
    // 4. Validasi Output JSON. Jika Gemini mengembalikan format yang tidak
    //    sesuai, sistem tetap aman dengan beralih ke fallback engine.
    let validatedData;
    try {
        validatedData = validateAiJson(aiRawOutput);
    }
    catch (validationError) {
        console.warn('[AI Validation Fallback]', validationError);
        validatedData = validateAiJson(generateFallbackJson(sanitizedInput));
    }
    // 5. Simpan Hasil AI ke Database PostgreSQL
    //    Disimpan sebagai 'pending' agar admin dapat memverifikasi hasil AI
    //    secara manual di Web Admin sebelum dianggap final.
    const { rows: insertRows } = await db_1.default.query(`INSERT INTO ai_results (user_id, prompt_type, raw_input, sanitized_input, ai_output_json, verification_status)
     VALUES ($1, $2, $3, $4, $5::jsonb, 'pending')
     RETURNING id`, [
        userId,
        promptType,
        userInput,
        sanitizedInput,
        JSON.stringify(validatedData),
    ]);
    const aiResultId = insertRows[0].id;
    // Catat Audit Log
    await (0, auditService_1.logAudit)({
        userId,
        action: 'AI_INSIGHT_GENERATED',
        resource: 'ai_results',
        resourceId: aiResultId,
        details: { promptType, riskLevel: validatedData.risk_level },
    });
    return {
        id: aiResultId,
        data: validatedData,
        verificationStatus: 'pending',
    };
}
/**
 * Intelligent Fallback Engine yang menghasilkan format JSON sesuai skema
 * jika Gemini API Key belum terpasang atau kuota habis.
 *
 * Engine ini membaca ringkasan keuangan yang dikirim mobile
 * (budget, total pengeluaran, sisa budget, persentase, rincian kategori)
 * sehingga hasilnya tetap relevan tanpa layanan AI eksternal.
 */
function generateFallbackJson(input) {
    const budget = extractRupiah(input, /budget bulanan[^\n]*?(\d[\d.,]*)/i);
    const totalExpense = extractRupiah(input, /total pengeluaran[^\n]*?(\d[\d.,]*)/i);
    const remaining = extractRupiah(input, /sisa budget[^\n]*?(\d[\d.,]*)/i);
    const percentMatch = input.match(/persentase budget terpakai[^\n]*?(\d+(?:[.,]\d+)?)\s*%/i);
    const parsedPercent = percentMatch
        ? Number(percentMatch[1].replace(',', '.'))
        : null;
    const categories = [];
    const categoryRegex = /^\s*\*\s*(.+?):\s*Rp\s*([\d.,]+)\s*$/gm;
    let categoryMatch;
    while ((categoryMatch = categoryRegex.exec(input)) !== null) {
        const amount = Number(categoryMatch[2].replace(/[^\d]/g, ''));
        if (amount > 0) {
            categories.push({ name: categoryMatch[1].trim(), amount });
        }
    }
    categories.sort((a, b) => b.amount - a.amount);
    const lower = input.toLowerCase();
    let category = categories[0]?.name ?? 'Kebutuhan Harian';
    if (categories.length === 0) {
        if (/makan|kopi|resto|bill|kafe/.test(lower)) {
            category = 'Makanan & Minuman';
        }
        else if (/bensin|ojek|transport|parkir/.test(lower)) {
            category = 'Transportasi';
        }
        else if (/belanja|mall|baju/.test(lower)) {
            category = 'Belanja & Kebutuhan';
        }
        else if (/hutang|pinjol|kredit|tagihan/.test(lower)) {
            category = 'Tagihan & Utilitas';
        }
    }
    let amount = totalExpense ?? 0;
    if (!amount) {
        const numMatch = input.match(/(\d[\d.,]*)/);
        if (numMatch) {
            amount = Number(numMatch[1].replace(/[^\d]/g, '')) || 0;
        }
    }
    const usedPercent = parsedPercent ?? (budget && budget > 0 ? (amount / budget) * 100 : 0);
    const isOverBudget = budget !== null && budget > 0 && amount > budget;
    const isNearBudget = budget !== null && budget > 0 && !isOverBudget && usedPercent >= 80;
    const remainingBudget = remaining ?? (budget !== null && budget > 0 ? budget - amount : null);
    let riskLevel = 'low';
    if (isOverBudget) {
        riskLevel = 'high';
    }
    else if (isNearBudget || usedPercent >= 60) {
        riskLevel = 'medium';
    }
    const percentText = usedPercent.toFixed(1);
    let summary;
    if (budget !== null && budget > 0) {
        if (isOverBudget) {
            summary =
                `Pengeluaran bulan ini ${formatRupiah(amount)} telah melebihi budget ` +
                    `${formatRupiah(budget)} (${percentText}% terpakai). ` +
                    'Perlu segera menekan pengeluaran yang tidak mendesak.';
        }
        else if (isNearBudget) {
            summary =
                `Pengeluaran bulan ini ${formatRupiah(amount)} sudah mencapai ` +
                    `${percentText}% dari budget ${formatRupiah(budget)}. ` +
                    'Sisa budget menipis, prioritaskan kebutuhan utama.';
        }
        else {
            summary =
                `Pengeluaran bulan ini ${formatRupiah(amount)} baru ${percentText}% ` +
                    `dari budget ${formatRupiah(budget)}. Kondisi keuangan masih sehat ` +
                    `dengan sisa budget ${formatRupiah(remainingBudget ?? budget - amount)}.`;
        }
    }
    else {
        summary =
            `Total pengeluaran bulan ini ${formatRupiah(amount)}. ` +
                'Budget bulanan belum diatur sehingga pemantauan keuangan belum optimal.';
    }
    const insights = [];
    if (category) {
        insights.push(`Pos pengeluaran terbesar saat ini ada pada ${category}.`);
    }
    if (remainingBudget !== null) {
        insights.push(isOverBudget
            ? `Defisit terhadap budget sebesar ${formatRupiah(Math.abs(remainingBudget))}.`
            : `Sisa budget yang tersedia ${formatRupiah(remainingBudget)}.`);
    }
    if (categories.length > 1) {
        insights.push(`Pengeluaran tersebar di ${categories.length} kategori, terbesar ` +
            `${formatRupiah(categories[0].amount)}.`);
    }
    if (insights.length === 0) {
        insights.push(`Aktivitas terdeteksi dominan pada pos pengeluaran ${category}.`);
    }
    const actionableAdvice = [];
    if (isOverBudget) {
        actionableAdvice.push('Hentikan sementara pengeluaran non-esensial sampai budget kembali seimbang.');
        actionableAdvice.push('Evaluasi pos pengeluaran terbesar dan tetapkan batas harian.');
    }
    else if (isNearBudget) {
        actionableAdvice.push('Kurangi pembelian yang tidak direncanakan dalam beberapa hari ke depan.');
        actionableAdvice.push('Sisihkan sisa budget untuk kebutuhan penting.');
    }
    else {
        actionableAdvice.push('Pertahankan pola belanja sesuai prioritas.');
        actionableAdvice.push('Sisihkan sebagian sisa budget untuk tabungan atau dana darurat.');
    }
    actionableAdvice.push('Catat setiap pengeluaran agar analisis AI berikutnya makin akurat.');
    const result = {
        summary,
        category_suggestion: category,
        total_amount: amount,
        risk_level: riskLevel,
        insights,
        actionable_advice: actionableAdvice,
    };
    return JSON.stringify(result);
}
function formatRupiah(value) {
    return `Rp ${new Intl.NumberFormat('id-ID').format(Math.round(value))}`;
}
function extractRupiah(input, pattern) {
    const match = input.match(pattern);
    if (!match)
        return null;
    const digits = match[1].replace(/[^\d]/g, '');
    if (!digits)
        return null;
    const value = Number(digits);
    return Number.isFinite(value) && value > 0 ? value : null;
}
/**
 * Verifikasi Manual Hasil AI oleh Web Admin
 */
async function verifyAiResult(aiResultId, adminId, status, verificationNote) {
    const updateResult = await db_1.default.query(`UPDATE ai_results
     SET verification_status = $1, verified_by = $2, verification_note = $3, verified_at = NOW()
     WHERE id = $4`, [status, adminId, verificationNote || null, aiResultId]);
    if ((updateResult.rowCount ?? 0) > 0) {
        await (0, auditService_1.logAudit)({
            userId: adminId,
            action: status === 'approved' ? 'AI_RESULT_APPROVED' : 'AI_RESULT_REJECTED',
            resource: 'ai_results',
            resourceId: aiResultId,
            details: { status, verificationNote },
        });
        return true;
    }
    return false;
}
