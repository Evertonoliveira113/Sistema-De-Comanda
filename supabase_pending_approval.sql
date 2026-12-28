-- Aprovação de fechamento de comandas
ALTER TABLE public.comandas
ADD COLUMN IF NOT EXISTS solicitacao_fechamento_em TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS solicitado_por UUID REFERENCES auth.users(id),
ADD COLUMN IF NOT EXISTS aprovado_por UUID REFERENCES auth.users(id),
ADD COLUMN IF NOT EXISTS aprovado_em TIMESTAMPTZ;

ALTER TABLE public.comandas DROP CONSTRAINT IF EXISTS comandas_status_check;
ALTER TABLE public.comandas
ADD CONSTRAINT comandas_status_check
CHECK (status IN ('aberta', 'pendente_aprovacao', 'fechada', 'cancelada'));

DROP INDEX IF EXISTS public.idx_unique_numero_aberta;
CREATE UNIQUE INDEX idx_unique_numero_aberta
ON public.comandas (numero_comanda)
WHERE status IN ('aberta', 'pendente_aprovacao');
