const express = require('express');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 3000);
const API_BASE_URL = (process.env.ADVBOX_API_BASE_URL || 'https://app.advbox.com.br/api/v1').replace(/\/$/, '');
const API_TOKEN = process.env.ADVBOX_API_TOKEN || '';

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

function sanitizeCpf(value = '') {
  return String(value).replace(/\D/g, '').slice(0, 11);
}

function maskCpf(value = '') {
  const digits = sanitizeCpf(value);
  if (digits.length !== 11) return value;
  return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
}

function formatText(value, fallback = 'Não informado') {
  if (value === null || value === undefined) return fallback;
  const stringValue = String(value).trim();
  return stringValue.length ? stringValue : fallback;
}

function pickCustomerName(item) {
  if (Array.isArray(item.customers) && item.customers.length > 0) {
    const firstCustomer = item.customers.find((customer) => customer && customer.name) || item.customers[0];
    return formatText(firstCustomer?.name, 'Cliente não informado');
  }

  return formatText(item.customer?.name, 'Cliente não informado');
}

function normalizeProcess(item) {
  const fase = formatText(item.stage, 'Sem fase');
  const etapa = formatText(item.step, 'Sem etapa');

  return {
    id: item.id ?? null,
    cliente: pickCustomerName(item),
    numeroProcesso: formatText(item.process_number, 'Sem número'),
    protocolo: formatText(item.protocol_number, 'Sem protocolo'),
    fase,
    etapa,
    situacao: `${fase} • ${etapa}`,
    tipo: formatText(item.type, 'Não informado'),
    grupo: formatText(item.group, 'Não informado'),
    responsavel: formatText(item.responsible, 'Não informado'),
    escritorio: formatText(item.office, 'Não informado')
  };
}

async function queryAdvboxByCpf(cpf) {
  const url = new URL(`${API_BASE_URL}/lawsuits`);
  url.searchParams.set('identification', cpf);

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${API_TOKEN}`,
      Accept: 'application/json'
    }
  });

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const errorMessage = typeof payload === 'string'
      ? payload
      : payload?.message || payload?.error || 'Falha ao consultar a ADVBOX.';

    const error = new Error(errorMessage);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }

  return payload;
}

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    app: 'consulta-processual-sales',
    envConfigurado: Boolean(API_TOKEN)
  });
});

app.get('/api/processos', async (req, res) => {
  const cpf = sanitizeCpf(req.query.cpf);

  if (!cpf || cpf.length !== 11) {
    return res.status(400).json({
      status: 'erro',
      message: 'Informe um CPF válido com 11 dígitos.'
    });
  }

  if (!API_TOKEN) {
    return res.status(500).json({
      status: 'erro',
      message: 'A integração não está configurada. Preencha ADVBOX_API_TOKEN no arquivo .env.'
    });
  }

  try {
    const payload = await queryAdvboxByCpf(cpf);
    const processosRaw = Array.isArray(payload?.data) ? payload.data : [];
    const processos = processosRaw.map(normalizeProcess);
    const totalProcessos = Number.isFinite(payload?.totalCount) ? payload.totalCount : processos.length;

    return res.json({
      status: 'ok',
      cpf: maskCpf(cpf),
      cpfNumerico: cpf,
      totalProcessos,
      processos
    });
  } catch (error) {
    const status = Number(error.status) || 500;
    return res.status(status).json({
      status: 'erro',
      message: error.message || 'Não foi possível consultar a ADVBOX.',
      details: error.payload || null
    });
  }
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`✅ Sistema interno rodando em http://localhost:${PORT}`);
});
