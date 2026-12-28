-- Migração: adiciona coluna taxa_servico na tabela comandas
-- Execute este arquivo no SQL Editor do Supabase ou via migração

ALTER TABLE public.comandas
  ADD COLUMN IF NOT EXISTS taxa_servico DECIMAL(10,2) NOT NULL DEFAULT 0.00;

-- Observação: este script apenas adiciona a coluna. A lógica de cálculo
-- é implementada via função/trigger em `supabase_functions_only.sql`.
