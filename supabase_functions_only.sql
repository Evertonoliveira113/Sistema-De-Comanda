-- ============================================
-- APENAS AS FUNÇÕES RPC PARA ATUALIZAR
-- Execute este arquivo no SQL Editor do Supabase
-- Se receber erros sobre funções já existentes, ignore (CREATE OR REPLACE é seguro)
-- ============================================

-- DROP old function signatures to avoid conflicts
DROP FUNCTION IF EXISTS public.update_user_status(is_active boolean, user_id uuid);
DROP FUNCTION IF EXISTS public.update_user_name(new_name text, user_id uuid);
DROP FUNCTION IF EXISTS public.update_user_role(new_role text, user_id uuid);

-- Function to update user status
CREATE OR REPLACE FUNCTION public.update_user_status(user_id uuid, is_active boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Update in usuarios table
  UPDATE public.usuarios
  SET ativo = is_active
  WHERE id = user_id;
  
  -- If deactivating, also update auth.users banned_until to block access
  IF NOT is_active THEN
    UPDATE auth.users
    SET banned_until = NOW() + INTERVAL '100 years'
    WHERE id = user_id;
  ELSE
    -- If activating, remove ban
    UPDATE auth.users
    SET banned_until = NULL
    WHERE id = user_id;
  END IF;
END;
$$;

-- Function to update user name and sync with auth.users metadata
CREATE OR REPLACE FUNCTION public.update_user_name(user_id uuid, new_name text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Update in usuarios table
  UPDATE public.usuarios
  SET nome = new_name
  WHERE id = user_id;
  
  -- Also update auth.users metadata (requires admin role)
  UPDATE auth.users
  SET raw_user_meta_data = jsonb_set(
    COALESCE(raw_user_meta_data, '{}'::jsonb),
    '{nome}',
    to_jsonb(new_name)
  )
  WHERE id = user_id;
END;
$$;

-- Function to update user role and sync with auth.users
CREATE OR REPLACE FUNCTION public.update_user_role(user_id uuid, new_role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF new_role NOT IN ('admin', 'garcom') THEN
    RAISE EXCEPTION 'Invalid role: %', new_role;
  END IF;
  
  -- Update in usuarios table
  UPDATE public.usuarios
  SET role = new_role
  WHERE id = user_id;
  
  -- Also update auth.users app_metadata (requires admin role)
  UPDATE auth.users
  SET raw_app_meta_data = jsonb_set(
    COALESCE(raw_app_meta_data, '{}'::jsonb),
    '{role}',
    to_jsonb(new_role)
  )
  WHERE id = user_id;
END;
$$;

-- Function to delete user
CREATE OR REPLACE FUNCTION public.delete_user(user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  DELETE FROM public.usuarios WHERE id = user_id;
END;
$$;

-- ============================================
-- Função e trigger: calcular e salvar `taxa_servico` ao fechar comanda
-- O excedente efetivamente pago acima do `total` da comanda é destinado à taxa de serviço.
-- Se houver pagamento via cartão, aplica-se o desconto de 5% sobre a taxa calculada.
-- Observação: a detecção de cartão usa comparação textual para manter compatibilidade.

CREATE OR REPLACE FUNCTION public.calcula_taxa_servico_on_close()
RETURNS TRIGGER AS $$
DECLARE
  paid_sum numeric := 0;
  extra numeric := 0;
  taxa numeric := 0;
  has_card boolean := false;
BEGIN
  -- Só processa quando a comanda for fechada
  IF TG_OP = 'UPDATE' AND NEW.status = 'fechada' AND OLD.status IS DISTINCT FROM 'fechada' THEN
    SELECT COALESCE(SUM(valor), 0) INTO paid_sum FROM pagamentos WHERE comanda_id = NEW.id;
    extra := GREATEST(0, paid_sum - COALESCE(NEW.total, 0));
    taxa := extra;

    -- Detecta pagamentos por cartão (Cartão de Débito/Crédito). Busca por texto 'cart' para compatibilidade.
    SELECT EXISTS(
      SELECT 1 FROM pagamentos WHERE comanda_id = NEW.id AND LOWER(forma_pagamento) LIKE '%cart%'
    ) INTO has_card;

    IF has_card THEN
      taxa := ROUND(taxa * 0.95, 2); -- aplica redução de 5%
    ELSE
      taxa := ROUND(taxa, 2);
    END IF;

    -- Atualiza a comanda com o valor calculado
    UPDATE public.comandas SET taxa_servico = taxa WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_calcula_taxa_servico ON public.comandas;

CREATE TRIGGER trg_calcula_taxa_servico
AFTER UPDATE ON public.comandas
FOR EACH ROW
WHEN (NEW.status = 'fechada' AND OLD.status IS DISTINCT FROM 'fechada')
EXECUTE FUNCTION public.calcula_taxa_servico_on_close();


