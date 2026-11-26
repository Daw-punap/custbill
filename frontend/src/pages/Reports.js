import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
    Box, Typography, Paper, Button, Chip, IconButton, Dialog,
    DialogTitle, DialogContent, DialogActions, TextField, MenuItem,
    CircularProgress, AppBar, Toolbar, Grid, Divider, Alert, Tooltip,
    Stack, useMediaQuery, FormControl, InputLabel, Select,
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
} from '@mui/material';
import {
    ArrowBack, Download, Refresh,
    PictureAsPdf as PdfIcon,
    Email as EmailIcon,
    Assessment as ReportIcon,
    Close as CloseIcon,
} from '@mui/icons-material';
import { toast } from 'react-toastify';
import { useNavigate } from 'react-router-dom';

const API_URL = process.env.REACT_APP_API_URL || '/api';

function Reports() {
    const navigate = useNavigate();
    const isMobile = useMediaQuery('(max-width:900px)');

    const today = new Date();
    const currentYear = today.getFullYear();
    const lastMonth = today.getMonth() === 0 ? 12 : today.getMonth();
    const lastMonthYear = today.getMonth() === 0 ? today.getFullYear() - 1 : currentYear;

    // Report type: 'monthly' | 'annual' | 'gst' | 'bicma' | 'complaints'
    const [reportType, setReportType] = useState('monthly');

    // Filters
    const [year, setYear] = useState(lastMonthYear);
    const [month, setMonth] = useState(lastMonth);

    // Preview data
    const [previewOpen, setPreviewOpen] = useState(false);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [previewData, setPreviewData] = useState(null);

    // Actions
    const [downloading, setDownloading] = useState(false);
    const [emailing, setEmailing] = useState(false);

    // Email dialog
    const [emailDialogOpen, setEmailDialogOpen] = useState(false);
    const [emailRecipients, setEmailRecipients] = useState('');

    // BICMA quarter
    const [quarter, setQuarter] = useState(Math.floor(today.getMonth() / 3) + 1);

    // Reset sensible defaults when the report type changes
    useEffect(() => {
        if (reportType === 'gst') {
            setMonth('');
            setYear(currentYear);
        } else if (reportType === 'monthly') {
            if (month === '' || month === null || month === undefined) {
                setMonth(lastMonth);
                setYear(lastMonthYear);
            }
        } else if (reportType === 'bicma') {
            setYear(currentYear);
            setQuarter(Math.floor(today.getMonth() / 3) + 1);
        } else if (reportType === 'complaints') {
            if (month === '' || month === null || month === undefined) {
                setMonth(lastMonth);
                setYear(lastMonthYear);
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reportType]);

    const years = [currentYear, currentYear - 1, currentYear - 2, currentYear - 3];
    const months = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December',
    ];

    // ============================================================
    // Build the API URL for the current selection.
    // NOTE: complaints uses a separate blueprint at /api/complaints,
    // so it is NOT routed through this helper — see handlePreview,
    // handleDownload, handleEmailSend which build the complaints
    // URL directly.
    // ============================================================
    const buildUrl = (action = '') => {
        const base = `${API_URL}/reports`;
        if (reportType === 'monthly') {
            return `${base}/monthly/${year}/${month}${action ? '/' + action : ''}`;
        }
        if (reportType === 'annual') {
            return `${base}/annual/${year}${action ? '/' + action : ''}`;
        }
        if (reportType === 'bicma') {
            return `${base}/bicma/${year}/${quarter}${action ? '/' + action : ''}`;
        }
        // GST — include month when selected, otherwise full year
        if (month === '' || month === null || month === undefined) {
            return `${base}/gst/${year}${action ? '/' + action : ''}`;
        }
        return `${base}/gst/${year}/${month}${action ? '/' + action : ''}`;
    };

    const getReportLabel = () => {
        if (reportType === 'monthly') {
            return `${months[month - 1]} ${year}`;
        }
        if (reportType === 'annual') {
            return `Year ${year}`;
        }
        if (reportType === 'bicma') {
            const qLabels = { 1: 'Jan-Mar', 2: 'Apr-Jun', 3: 'Jul-Sep', 4: 'Oct-Dec' };
            return `BICMA — Q${quarter} (${qLabels[quarter]}) ${year}`;
        }
        if (reportType === 'complaints') {
            return `Complaints — ${months[month - 1]} ${year}`;
        }
        // GST
        if (month === '' || month === null || month === undefined) {
            return `GST — Full Year ${year}`;
        }
        return `GST — ${months[month - 1]} ${year}`;
    };

    // ============================================================
    // Preview
    // ============================================================
    const handlePreview = async () => {
    // Capture the *current* values atomically
    const activeType = reportType;
    const activeYear = year;
    const activeMonth = month;

    try {
        setPreviewLoading(true);
        setPreviewOpen(true);
        setPreviewData(null);

        const token = localStorage.getItem('token');

        if (activeType === 'complaints') {
            const r = await axios.get(`${API_URL}/complaints`, {
                params: { year: activeYear, month: activeMonth, per_page: 200 },
                headers: { Authorization: `Bearer ${token}` },
            });
            setPreviewData({
                __type: 'complaints',
                complaints: r.data.complaints || [],
                total: r.data.total || 0,
                period: { label: `${months[activeMonth - 1]} ${activeYear}` },
            });
        } else {
            // Build URL from captured values, NOT from buildUrl() which reads state
            const base = `${API_URL}/reports`;
            let url;
            if (activeType === 'monthly') {
                url = `${base}/monthly/${activeYear}/${activeMonth}`;
            } else if (activeType === 'annual') {
                url = `${base}/annual/${activeYear}`;
            } else if (activeType === 'bicma') {
                url = `${base}/bicma/${activeYear}/${quarter}`;
            } else {
                // GST
                url = (activeMonth === '' || activeMonth == null)
                    ? `${base}/gst/${activeYear}`
                    : `${base}/gst/${activeYear}/${activeMonth}`;
            }

            const r = await axios.get(url, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setPreviewData({ __type: activeType, ...r.data });
        }
    } catch (e) {
        console.error('Preview error:', e);
        toast.error(e.response?.data?.error || 'Failed to load preview');
        setPreviewOpen(false);
    } finally {
        setPreviewLoading(false);
    }
    };

    // ============================================================
    // Download Excel
    // ============================================================
    const handleDownload = async () => {
        try {
            setDownloading(true);
            const token = localStorage.getItem('token');

            // Complaints uses a different endpoint and query-string style
            let url;
            if (reportType === 'complaints') {
                url = `${API_URL}/complaints/export-excel?year=${year}&month=${month}`;
            } else {
                url = buildUrl('excel');
            }

            const r = await axios.get(url, {
                headers: { Authorization: `Bearer ${token}` },
                responseType: 'blob',
                validateStatus: () => true,
            });

            const contentType = r.headers['content-type'] || '';
            if (r.status !== 200 || contentType.includes('application/json')) {
                let errMsg = 'Download failed';
                try {
                    const text = await r.data.text();
                    const parsed = JSON.parse(text);
                    errMsg = parsed.error || errMsg;
                } catch { /* ignore */ }
                throw new Error(errMsg);
            }

            let filename;
            if (reportType === 'monthly') {
                filename = `Monthly_Report_${year}_${String(month).padStart(2, '0')}.xlsx`;
            } else if (reportType === 'annual') {
                filename = `Annual_Report_${year}.xlsx`;
            } else if (reportType === 'bicma') {
                const qLabels = { 1: 'Jan-Mar', 2: 'Apr-Jun', 3: 'Jul-Sep', 4: 'Oct-Dec' };
                filename = `BICMA_Report_${year}_Q${quarter}_${qLabels[quarter]}.xlsx`;
            } else if (reportType === 'complaints') {
                filename = `Complaints_${year}_${String(month).padStart(2, '0')}.xlsx`;
            } else {
                // GST
                if (month === '' || month === null || month === undefined) {
                    filename = `GST_Report_${year}.xlsx`;
                } else {
                    filename = `GST_Report_${year}_${String(month).padStart(2, '0')}.xlsx`;
                }
            }

            const blobUrl = window.URL.createObjectURL(new Blob([r.data]));
            const a = document.createElement('a');
            a.href = blobUrl;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(blobUrl);

            toast.success(`${filename} downloaded`);
        } catch (e) {
            console.error('Download error:', e);
            toast.error(e.message || 'Failed to download');
        } finally {
            setDownloading(false);
        }
    };

    // ============================================================
    // Email
    // ============================================================
    const openEmailDialog = () => {
        setEmailRecipients('');
        setEmailDialogOpen(true);
    };

    const handleEmailSend = async () => {
        try {
            setEmailing(true);
            const token = localStorage.getItem('token');

            let url;
            let payload;

            if (reportType === 'complaints') {
                url = `${API_URL}/complaints/email`;
                payload = {
                    year: year,
                    month: month,
                    recipients: emailRecipients || undefined,
                };
            } else {
                url = buildUrl('email');
                payload = emailRecipients ? { recipients: emailRecipients } : {};
            }

            const r = await axios.post(url, payload, {
                headers: { Authorization: `Bearer ${token}` },
            });

            toast.success(r.data?.message || 'Report emailed');
            setEmailDialogOpen(false);
        } catch (e) {
            console.error('Email error:', e);
            toast.error(e.response?.data?.error || 'Failed to send email');
        } finally {
            setEmailing(false);
        }
    };

    // ============================================================
    // Render
    // ============================================================
    return (
        <Box sx={{ minHeight: '100vh', bgcolor: '#f5f7fa' }}>
            <AppBar
                position="static"
                elevation={0}
                sx={{
                    background: 'linear-gradient(90deg, #1565c0 0%, #1976d2 100%)',
                    boxShadow: '0 2px 12px rgba(21, 101, 192, 0.25)',
                }}
            >
                <Toolbar sx={{ gap: 1 }}>
                    <IconButton color="inherit" edge="start" onClick={() => navigate('/')}>
                        <ArrowBack />
                    </IconButton>
                    <Typography
                        variant="h6"
                        sx={{
                            flexGrow: 1,
                            fontWeight: 600,
                            fontSize: { xs: '1rem', md: '1.25rem' },
                        }}
                    >
                        Reports
                    </Typography>
                </Toolbar>
            </AppBar>

            <Box sx={{ p: { xs: 2, sm: 3, md: 4 }, maxWidth: 1200, mx: 'auto' }}>
                <Box sx={{ mb: 3 }}>
                    <Typography variant="h5" sx={{ fontWeight: 700, color: '#1a237e', mb: 1 }}>
                        Generate Reports
                    </Typography>
                    <Typography variant="body2" color="textSecondary">
                        Preview, download, or email financial reports.
                        Monthly reports group invoices by service month (e.g. October 2026).
                    </Typography>
                </Box>

                {/* ===== Type selector cards ===== */}
                <Grid container spacing={2} sx={{ mb: 3 }}>
                    {[
                        {
                            key: 'monthly',
                            title: 'Monthly Report',
                            desc: 'Revenue, collections, expenses',
                            color: '#1976d2',
                        },
                        {
                            key: 'annual',
                            title: 'Annual Report',
                            desc: '12-month rollup with year-end totals',
                            color: '#2e7d32',
                        },
                        {
                            key: 'gst',
                            title: 'GST Report',
                            desc: 'Taxable sales & GST per invoice',
                            color: '#7b1fa2',
                        },
                        {
                            key: 'bicma',
                            title: 'BICMA Report',
                            desc: 'Regulatory quarterly report for BICMA',
                            color: '#ed6c02',
                        },
                        {
                            key: 'complaints',
                            title: 'Complaints Report',
                            desc: 'Monthly complaint log for BICMA',
                            color: '#0288d1',
                        },
                    ].map((t) => (
                        <Grid item xs={12} sm={6} md={3} key={t.key}>
                            <Paper
                                onClick={() => setReportType(t.key)}
                                sx={{
                                    p: 2.5,
                                    borderRadius: 3,
                                    cursor: 'pointer',
                                    border: reportType === t.key
                                        ? `2px solid ${t.color}`
                                        : '1px solid #eaeef2',
                                    transition: 'all 0.2s',
                                    '&:hover': {
                                        boxShadow: '0 4px 14px rgba(0,0,0,0.08)',
                                        transform: 'translateY(-2px)',
                                    },
                                }}
                            >
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1 }}>
                                    <ReportIcon sx={{ color: t.color, fontSize: 32 }} />
                                    <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                                        {t.title}
                                    </Typography>
                                </Box>
                                <Typography variant="caption" color="textSecondary">
                                    {t.desc}
                                </Typography>
                            </Paper>
                        </Grid>
                    ))}
                </Grid>

                {/* ===== Filters + actions ===== */}
                <Paper sx={{ p: 3, borderRadius: 3, mb: 3 }}>
                    <Grid container spacing={2} alignItems="flex-end">
                        <Grid item xs={12} sm={4} md={3}>
                            <FormControl fullWidth>
                                <InputLabel>Year</InputLabel>
                                <Select
                                    value={year}
                                    label="Year"
                                    onChange={(e) => setYear(e.target.value)}
                                >
                                    {years.map((y) => (
                                        <MenuItem key={y} value={y}>{y}</MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                        </Grid>

                        {(reportType === 'monthly' || reportType === 'gst' || reportType === 'complaints') && (
                            <Grid item xs={12} sm={4} md={3}>
                                <FormControl fullWidth>
                                    <InputLabel>Month</InputLabel>
                                    <Select
                                        value={month}
                                        label="Month"
                                        onChange={(e) => setMonth(e.target.value)}
                                    >
                                        {/* "All" only makes sense for GST */}
                                        {reportType === 'gst' && (
                                            <MenuItem value="">
                                                <em>All (full year)</em>
                                            </MenuItem>
                                        )}
                                        {months.map((m, idx) => (
                                            <MenuItem key={idx + 1} value={idx + 1}>{m}</MenuItem>
                                        ))}
                                    </Select>
                                </FormControl>
                            </Grid>
                        )}

                        {reportType === 'bicma' && (
                            <Grid item xs={12} sm={4} md={3}>
                                <FormControl fullWidth>
                                    <InputLabel>Quarter</InputLabel>
                                    <Select
                                        value={quarter}
                                        label="Quarter"
                                        onChange={(e) => setQuarter(e.target.value)}
                                    >
                                        <MenuItem value={1}>Q1 (Jan-Mar)</MenuItem>
                                        <MenuItem value={2}>Q2 (Apr-Jun)</MenuItem>
                                        <MenuItem value={3}>Q3 (Jul-Sep)</MenuItem>
                                        <MenuItem value={4}>Q4 (Oct-Dec)</MenuItem>
                                    </Select>
                                </FormControl>
                            </Grid>
                        )}

                        <Grid item xs={12} sm={12} md={6}>
                            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                                <Button
                                    variant="outlined"
                                    startIcon={<Refresh />}
                                    onClick={handlePreview}
                                    sx={{ borderRadius: 2, textTransform: 'none' }}
                                >
                                    Preview
                                </Button>
                                <Button
                                    variant="contained"
                                    startIcon={downloading ? <CircularProgress size={16} color="inherit" /> : <Download />}
                                    onClick={handleDownload}
                                    disabled={downloading}
                                    sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
                                >
                                    {downloading ? 'Downloading...' : 'Download Excel'}
                                </Button>
                                <Button
                                    variant="contained"
                                    color="secondary"
                                    startIcon={<EmailIcon />}
                                    onClick={openEmailDialog}
                                    sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
                                >
                                    Email
                                </Button>
                            </Stack>
                        </Grid>
                    </Grid>

                    <Divider sx={{ my: 2 }} />

                    <Typography variant="caption" color="textSecondary">
                        Selected: <strong>{getReportLabel()}</strong>
                    </Typography>
                </Paper>

                <Alert severity="info" sx={{ borderRadius: 2 }}>
                    <Typography variant="body2">
                        <strong>Tip:</strong> Reports group data by <em>service month</em>,
                        not calendar date. So the October 2026 report includes all invoices
                        with <code>invoice_month = 10, invoice_year = 2026</code> — whether they
                        were paid on 28 September (prepaid) or 3 November (postpaid).
                    </Typography>
                </Alert>
            </Box>

            {/* ===== Preview Dialog ===== */}
            <Dialog
                open={previewOpen}
                onClose={() => setPreviewOpen(false)}
                maxWidth="lg"
                fullWidth
                fullScreen={isMobile}
                PaperProps={{ sx: { borderRadius: isMobile ? 0 : 3 } }}
            >
                <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                    <Box>
                        {(previewData?.__type || reportType) === 'monthly' && `Monthly Report — ${months[month - 1]} ${year}`}
                        {(previewData?.__type || reportType) === 'annual' && `Annual Report — ${year}`}
                        {(previewData?.__type || reportType) === 'bicma' && `BICMA Report — Q${quarter} ${year}`}
                        {(previewData?.__type || reportType) === 'complaints' && `Complaints — ${months[month - 1]} ${year}`}
                        {(previewData?.__type || reportType) === 'gst' && (
                            month === '' || month == null
                                ? `GST Report — Full Year ${year}`
                                : `GST Report — ${months[month - 1]} ${year}`
                        )}
                    </Box>
                    <IconButton onClick={() => setPreviewOpen(false)}>
                        <CloseIcon />
                    </IconButton>
                </DialogTitle>
                <DialogContent dividers>
                    {previewLoading ? (
                        <Box sx={{ textAlign: 'center', py: 8 }}>
                            <CircularProgress />
                            <Typography variant="body2" color="textSecondary" sx={{ mt: 2 }}>
                                Loading preview...
                            </Typography>
                        </Box>
                    ) : previewData ? (
                        <PreviewContent type={reportType} data={previewData} />
                    ) : (
                        <Typography color="textSecondary">No data.</Typography>
                    )}
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button onClick={() => setPreviewOpen(false)} sx={{ textTransform: 'none' }}>
                        Close
                    </Button>
                    <Button
                        variant="contained"
                        startIcon={<Download />}
                        onClick={handleDownload}
                        disabled={downloading}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
                    >
                        Download Excel
                    </Button>
                </DialogActions>
            </Dialog>

            {/* ===== Email Dialog ===== */}
            <Dialog
                open={emailDialogOpen}
                onClose={() => setEmailDialogOpen(false)}
                maxWidth="sm"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 600 }}>
                    Email Report
                </DialogTitle>
                <DialogContent dividers>
                    <Typography variant="body2" sx={{ mb: 2 }}>
                        Sending: <strong>{getReportLabel()}</strong>
                    </Typography>
                    <TextField
                        fullWidth
                        label="Recipients (comma-separated)"
                        value={emailRecipients}
                        onChange={(e) => setEmailRecipients(e.target.value)}
                        placeholder="revenue@skd.bt, account@skd.bt"
                        helperText="Leave blank to use the default recipients from .env"
                        multiline
                        rows={2}
                    />
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button onClick={() => setEmailDialogOpen(false)} disabled={emailing} sx={{ textTransform: 'none' }}>
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        color="secondary"
                        startIcon={emailing ? <CircularProgress size={16} color="inherit" /> : <EmailIcon />}
                        onClick={handleEmailSend}
                        disabled={emailing}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, px: 3 }}
                    >
                        {emailing ? 'Sending...' : 'Send Email'}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}

// ============================================================
// Preview content — dispatch per report type
// ============================================================
function PreviewContent({ type, data }) {
    // Trust the tag on the data first — falls back to the prop
    const activeType = data?.__type || type;
    if (activeType === 'monthly') return <PreviewMonthly data={data} />;
    if (activeType === 'annual') return <PreviewAnnual data={data} />;
    if (activeType === 'bicma') return <PreviewBICMA data={data} />;
    if (activeType === 'complaints') return <PreviewComplaints data={data} />;
    return <PreviewGST data={data} />;
}

function PreviewBICMA({ data }) {
    return (
        <Box>
            <Typography variant="subtitle2" sx={{ mb: 1, color: '#ed6c02' }}>
                BICMA QUARTERLY REPORT — {data.period?.title_label}
            </Typography>
            <Typography variant="body2" sx={{ mb: 2 }}>
                <strong>Operator:</strong> {data.operator_name}
            </Typography>

            <TableContainer component={Paper} variant="outlined">
                <Table size="small">
                    <TableHead>
                        <TableRow>
                            <TableCell sx={{ fontWeight: 600 }}>Dzongkhag</TableCell>
                            <TableCell align="right" sx={{ fontWeight: 600 }}>
                                Total Connected
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 600 }}>
                                Households ≥5 Mbps
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 600 }}>
                                Businesses &gt;10 Mbps
                            </TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {data.rows?.map((r) => (
                            <TableRow key={r.dzongkhag}>
                                <TableCell sx={{ fontWeight: r.dzongkhag === 'Samtse' ? 600 : 400 }}>
                                    {r.dzongkhag}
                                </TableCell>
                                <TableCell align="right">{r.total_connected}</TableCell>
                                <TableCell align="right">{r.households_5mbps}</TableCell>
                                <TableCell align="right">{r.businesses_10mbps}</TableCell>
                            </TableRow>
                        ))}
                        <TableRow sx={{ bgcolor: '#f5f5f5' }}>
                            <TableCell sx={{ fontWeight: 700 }}>Total</TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700 }}>
                                {data.totals?.total_connected}
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700 }}>
                                {data.totals?.households_5mbps}
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700 }}>
                                {data.totals?.businesses_10mbps}
                            </TableCell>
                        </TableRow>
                    </TableBody>
                </Table>
            </TableContainer>

            <Typography variant="caption" color="textSecondary" sx={{ mt: 2, display: 'block' }}>
                Only Samtse shows activity. Other dzongkhags will populate when SKD expands.
            </Typography>
        </Box>
    );
}

function PreviewComplaints({ data }) {
    const complaints = data.complaints || [];
    const total = data.total || complaints.length;

    const cableCount = complaints.filter((c) => c.service_type === 'cable').length;
    const internetCount = complaints.filter((c) => c.service_type === 'internet').length;

    // Group by subject
    const bySubject = {};
    complaints.forEach((c) => {
        const key = c.subject || 'Unspecified';
        bySubject[key] = (bySubject[key] || 0) + 1;
    });
    const subjectRows = Object.entries(bySubject)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);

    return (
        <Box>
            <Typography variant="subtitle2" sx={{ mb: 1, color: '#0288d1' }}>
                COMPLAINTS SUMMARY — {data.period?.label}
            </Typography>

            <TableContainer component={Paper} variant="outlined" sx={{ mb: 3 }}>
                <Table size="small">
                    <TableBody>
                        <TableRow>
                            <TableCell sx={{ fontWeight: 600 }}>Total Complaints</TableCell>
                            <TableCell>{total}</TableCell>
                        </TableRow>
                        <TableRow>
                            <TableCell sx={{ fontWeight: 600 }}>Cable</TableCell>
                            <TableCell>{cableCount}</TableCell>
                        </TableRow>
                        <TableRow>
                            <TableCell sx={{ fontWeight: 600 }}>Internet</TableCell>
                            <TableCell>{internetCount}</TableCell>
                        </TableRow>
                    </TableBody>
                </Table>
            </TableContainer>

            {subjectRows.length > 0 && (
                <>
                    <Typography variant="subtitle2" sx={{ mb: 1, color: '#0288d1' }}>
                        TOP SUBJECTS
                    </Typography>
                    <TableContainer component={Paper} variant="outlined">
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell sx={{ fontWeight: 600 }}>Subject</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 600 }}>Count</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {subjectRows.map(([subject, count]) => (
                                    <TableRow key={subject}>
                                        <TableCell>{subject}</TableCell>
                                        <TableCell align="right">{count}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                </>
            )}

            <Typography variant="caption" color="textSecondary" sx={{ mt: 2, display: 'block' }}>
                Preview shows first 200 complaints. Download the Excel for the full list.
            </Typography>
        </Box>
    );
}

function PreviewMonthly({ data }) {
    const s = data.summary || {};
    const fmt = (n) => `Nu. ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const rows = [
        ['Opening Customers', s.opening_customers],
        ['New Customers', s.new_customers],
        ['Churned Customers', s.churned_customers],
        ['Closing Customers', s.closing_customers],
        ['Churn Rate', `${s.churn_rate}%`],
        ['MRR', fmt(s.mrr)],
        ['Installation Revenue', fmt(s.installation_revenue)],
        ['Late Fees', fmt(s.late_fees)],
        ['Discounts', fmt(s.discounts)],
        ['GST Collected', fmt(s.gst_collected)],
        ['Billed', fmt(s.billed)],
        ['Collected', fmt(s.collected)],
        ['Outstanding', fmt(s.outstanding)],
        ['Collection Rate', `${s.collection_rate}%`],
        ['ARPU', fmt(s.arpu)],
        ['DSO', `${s.dso} days`],
        ['Total Expenses', fmt(s.total_expenses)],
        ['Profit', fmt(s.profit)],
    ];

    return (
        <Box>
            <Typography variant="subtitle2" sx={{ mb: 1, color: '#1976d2' }}>
                SUMMARY
            </Typography>
            <TableContainer component={Paper} variant="outlined" sx={{ mb: 3 }}>
                <Table size="small">
                    <TableBody>
                        {rows.map(([label, value]) => (
                            <TableRow key={label}>
                                <TableCell sx={{ fontWeight: 600, width: '60%' }}>{label}</TableCell>
                                <TableCell>{value}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </TableContainer>

            {data.revenue_by_package?.length > 0 && (
                <>
                    <Typography variant="subtitle2" sx={{ mb: 1, color: '#1976d2' }}>
                        REVENUE BY PACKAGE
                    </Typography>
                    <TableContainer component={Paper} variant="outlined">
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell sx={{ fontWeight: 600 }}>Package</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 600 }}>Customers</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 600 }}>Total</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {data.revenue_by_package.slice(0, 10).map((p) => (
                                    <TableRow key={p.package}>
                                        <TableCell>{p.package}</TableCell>
                                        <TableCell align="right">{p.customers}</TableCell>
                                        <TableCell align="right">
                                            Nu. {p.total.toLocaleString()}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                </>
            )}

            {data.expenses_by_category?.length > 0 && (
                <>
                    <Typography variant="subtitle2" sx={{ mb: 1, mt: 3, color: '#7b1fa2' }}>
                        EXPENSES
                    </Typography>
                    <TableContainer component={Paper} variant="outlined">
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell sx={{ fontWeight: 600 }}>Category</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 600 }}>Count</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 600 }}>Total</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {data.expenses_by_category.map((e) => (
                                    <TableRow key={e.category}>
                                        <TableCell sx={{ textTransform: 'capitalize' }}>{e.category}</TableCell>
                                        <TableCell align="right">{e.count}</TableCell>
                                        <TableCell align="right">
                                            Nu. {e.total.toLocaleString()}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                </>
            )}
        </Box>
    );
}

function PreviewAnnual({ data }) {
    const t = data.totals || {};
    const fmt = (n) => `Nu. ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const rows = [
        ['Total Billed', fmt(t.billed)],
        ['Total Collected', fmt(t.collected)],
        ['Total Outstanding', fmt(t.outstanding)],
        ['Collection Rate', `${t.collection_rate}%`],
        ['Total MRR', fmt(t.mrr)],
        ['Installation Revenue', fmt(t.installation_revenue)],
        ['Late Fees', fmt(t.late_fees)],
        ['Discounts', fmt(t.discounts)],
        ['GST Collected', fmt(t.gst_collected)],
        ['Total Expenses', fmt(t.total_expenses)],
        ['Profit', fmt(t.profit)],
        ['New Customers (year)', t.new_customers],
        ['Churned Customers (year)', t.churned_customers],
        ['Average ARPU', fmt(t.avg_arpu)],
        ['Average Churn Rate', `${t.avg_churn_rate}%`],
    ];

    return (
        <Box>
            <Typography variant="subtitle2" sx={{ mb: 1, color: '#2e7d32' }}>
                ANNUAL SUMMARY
            </Typography>
            <TableContainer component={Paper} variant="outlined" sx={{ mb: 3 }}>
                <Table size="small">
                    <TableBody>
                        {rows.map(([label, value]) => (
                            <TableRow key={label}>
                                <TableCell sx={{ fontWeight: 600, width: '60%' }}>{label}</TableCell>
                                <TableCell>{value}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </TableContainer>

            {data.monthly_breakdown?.length > 0 && (
                <>
                    <Typography variant="subtitle2" sx={{ mb: 1, color: '#2e7d32' }}>
                        MONTHLY BREAKDOWN
                    </Typography>
                    <TableContainer component={Paper} variant="outlined">
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell sx={{ fontWeight: 600 }}>Month</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 600 }}>Billed</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 600 }}>Collected</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 600 }}>Expenses</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 600 }}>Profit</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {data.monthly_breakdown.map((m) => (
                                    <TableRow key={m.month}>
                                        <TableCell>{m.month}</TableCell>
                                        <TableCell align="right">Nu. {m.billed.toLocaleString()}</TableCell>
                                        <TableCell align="right">Nu. {m.collected.toLocaleString()}</TableCell>
                                        <TableCell align="right">Nu. {m.expenses.toLocaleString()}</TableCell>
                                        <TableCell align="right">Nu. {m.profit.toLocaleString()}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                </>
            )}
        </Box>
    );
}

function PreviewGST({ data }) {
    const s = data.summary || {};
    const fmt = (n) => `Nu. ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    return (
        <Box>
            <Typography variant="subtitle2" sx={{ mb: 1, color: '#7b1fa2' }}>
                GST SUMMARY
            </Typography>
            <TableContainer component={Paper} variant="outlined" sx={{ mb: 3 }}>
                <Table size="small">
                    <TableBody>
                        <TableRow>
                            <TableCell sx={{ fontWeight: 600 }}>Total Invoices</TableCell>
                            <TableCell>{s.total_invoices}</TableCell>
                        </TableRow>
                        <TableRow>
                            <TableCell sx={{ fontWeight: 600 }}>Total Taxable Amount</TableCell>
                            <TableCell>{fmt(s.total_taxable)}</TableCell>
                        </TableRow>
                        <TableRow>
                            <TableCell sx={{ fontWeight: 600 }}>Total GST Collected</TableCell>
                            <TableCell>{fmt(s.total_gst)}</TableCell>
                        </TableRow>
                        <TableRow>
                            <TableCell sx={{ fontWeight: 600 }}>Total Billed</TableCell>
                            <TableCell>{fmt(s.total_billed)}</TableCell>
                        </TableRow>
                    </TableBody>
                </Table>
            </TableContainer>

            {data.rows?.length > 0 && (
                <>
                    <Typography variant="subtitle2" sx={{ mb: 1, color: '#7b1fa2' }}>
                        INVOICE DETAILS (first 20)
                    </Typography>
                    <TableContainer component={Paper} variant="outlined">
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell sx={{ fontWeight: 600 }}>Invoice #</TableCell>
                                    <TableCell sx={{ fontWeight: 600 }}>Customer</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 600 }}>Taxable</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 600 }}>GST</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {data.rows.slice(0, 20).map((r) => (
                                    <TableRow key={r.invoice_number}>
                                        <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>
                                            {r.invoice_number}
                                        </TableCell>
                                        <TableCell>{r.customer_name}</TableCell>
                                        <TableCell align="right">Nu. {r.taxable_amount.toLocaleString()}</TableCell>
                                        <TableCell align="right">Nu. {r.gst_amount.toLocaleString()}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                    {data.rows.length > 20 && (
                        <Typography variant="caption" color="textSecondary" sx={{ mt: 1, display: 'block' }}>
                            Showing first 20 of {data.rows.length} invoices. Download the Excel for the full list.
                        </Typography>
                    )}
                </>
            )}
        </Box>
    );
}

export default Reports;