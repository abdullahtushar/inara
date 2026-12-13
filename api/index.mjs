import { handleApiRequest } from '../lib/backend.mjs';

export default async function handler(req, res) {
  return handleApiRequest(req, res);
}

