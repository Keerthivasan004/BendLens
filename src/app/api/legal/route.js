import { NextResponse } from 'next/server';
import UniversalApiCrawler from '@/lib/universalApiCrawler';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 60;

/**
 * Universal Legal & Compliance Endpoint
 * Discovers and extracts authentic Privacy Policy and Terms of Service contents for any target URL.
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const docUrl = searchParams.get('docUrl');
    const docTitle = searchParams.get('title') || 'Policy Document';
    if (docUrl) {
      const policyDoc = await UniversalApiCrawler.extractSinglePolicyDocument(docUrl, docTitle);
      if (!policyDoc) {
        return NextResponse.json({ success: false, error: 'Failed to extract policy document from URL' }, { status: 404 });
      }
      return NextResponse.json({ success: true, policyDocument: policyDoc }, {
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' }
      });
    }

    const targetUrl = searchParams.get('url');

    if (!targetUrl) {
      return NextResponse.json({ success: false, error: 'URL parameter is required' }, { status: 400 });
    }

    const skipPrivacy = searchParams.get('skipPrivacy') === '1' || searchParams.get('skipPrivacy') === 'true';
    const skipTerms = searchParams.get('skipTerms') === '1' || searchParams.get('skipTerms') === 'true';
    const legalDocuments = await UniversalApiCrawler.fetchLegalDocuments(targetUrl, { skipPrivacy, skipTerms });

    return NextResponse.json({
      success: true,
      targetUrl,
      legalDocuments
    }, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate'
      }
    });
  } catch (err) {
    console.error('[API /api/legal GET] Error:', err?.message || err);
    return NextResponse.json({
      success: false,
      error: err.message || 'Failed to extract legal documents'
    }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const targetUrl = body.url || body.targetUrl;

    if (!targetUrl) {
      return NextResponse.json({ success: false, error: 'URL is required in request body' }, { status: 400 });
    }

    const customHeaders = body.headers || body.customHeaders || {};
    const skipPrivacy = Boolean(body.skipPrivacy);
    const skipTerms = Boolean(body.skipTerms);
    const legalDocuments = await UniversalApiCrawler.fetchLegalDocuments(targetUrl, { customHeaders, skipPrivacy, skipTerms });

    return NextResponse.json({
      success: true,
      targetUrl,
      legalDocuments
    }, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate'
      }
    });
  } catch (err) {
    console.error('[API /api/legal GET] Error:', err?.message || err);
    return NextResponse.json({
      success: false,
      error: err.message || 'Failed to extract legal documents'
    }, { status: 500 });
  }
}
