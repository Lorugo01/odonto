-- Nova tabela de preços (base R$ 120). O anual continua valendo 10 meses.
-- Vale para quem assinar a partir de agora; assinaturas já criadas no Asaas
-- mantêm o valor delas. Depois disso, preços se editam em Administração geral → Planos.
UPDATE "Plan" SET "monthlyCents" = 12000, "yearlyCents" = 120000, "updatedAt" = CURRENT_TIMESTAMP WHERE code = 'essencial';
UPDATE "Plan" SET "monthlyCents" = 24000, "yearlyCents" = 240000, "updatedAt" = CURRENT_TIMESTAMP WHERE code = 'clinica';
UPDATE "Plan" SET "monthlyCents" = 40000, "yearlyCents" = 400000, "updatedAt" = CURRENT_TIMESTAMP WHERE code = 'ilimitado';
