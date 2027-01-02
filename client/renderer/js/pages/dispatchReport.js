const DispatchReportPage = {
  outwardList: [],
  addresses: [],
  selectedAddressId: null,
  currentOutwardNo: '',
  currentReport: null,

  formatDateSlash(str) {
    if (!str) return '';
    const match = String(str).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return `${parseInt(match[3], 10)}/${parseInt(match[2], 10)}/${match[1]}`;
    }
    return String(str);
  },

  escapeHtml(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  },

  async render(container, params = {}) {
    if (params.outwardNo) {
      this.currentOutwardNo = params.outwardNo;
    }

    container.innerHTML = `
      <div style="display: flex; justify-content: end; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 12px;">
        <button id="dr-print-btn" class="btn btn-secondary" disabled>Print</button>
        <button id="dr-export-btn" class="btn btn-secondary" disabled>Export</button>
      </div>

      <!-- Search & Dispatch From Controls -->
      <div class="card" style="margin-bottom: 20px; padding: 20px; background: #FFFFFF; border: 1px solid var(--border);">
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 20px; align-items: end;">
          <!-- Outward No Search -->
          <div style="position: relative;">
            <label class="form-label">Search by Outward No (Invoice No)</label>
            <div style="display: flex; gap: 8px;">
              <div style="position: relative; flex: 1;">
                <input type="text" id="dr-outward-search" class="form-control" placeholder="Type or select Outward No..." autocomplete="off" style="font-weight: 600; padding-right: 28px;" value="${this.escapeHtml(this.currentOutwardNo)}">
                <span id="dr-outward-clear" title="Show All / Clear" style="position: absolute; right: 10px; top: 50%; transform: translateY(-50%); cursor: pointer; color: var(--neutral); font-size: 16px; font-weight: bold; line-height: 1; user-select: none;">&times;</span>
                <div id="dr-outward-dropdown" class="card no-scrollbar" style="display: none; position: absolute; top: calc(100% + 4px); left: 0; width: 100%; max-height: 260px; overflow-y: auto; z-index: 100; box-shadow: var(--shadow-lg); padding: 4px 0; border: 1px solid var(--border); background: #FFFFFF;"></div>
              </div>
              <button type="button" id="dr-search-btn" class="btn btn-primary" style="height: 38px; padding: 0 18px;">Search</button>
            </div>
          </div>

          <!-- Dispatch From Address Selector -->
          <div>
            <label class="form-label">Dispatch From Address</label>
            <div style="display: flex; gap: 8px; align-items: center;">
              <select id="dr-address-select" class="form-control" style="flex: 1;"></select>
              <button type="button" id="dr-edit-address-btn" class="btn btn-secondary btn-sm" style="height: 38px; white-space: nowrap;">Edit</button>
              <button type="button" id="dr-add-address-btn" class="btn btn-secondary btn-sm" style="height: 38px; white-space: nowrap;">+ Add New</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Report Preview Container -->
      <div id="dr-preview-container">
        <div class="card" style="text-align: center; padding: 40px 20px; color: var(--neutral);">
          Select or search an Outward No to generate the Dispatch Report.
        </div>
      </div>
    `;

    await Promise.all([this.loadOutwardNumbers(), this.loadAddresses()]);
    this.bindEvents();

    if (this.currentOutwardNo) {
      await this.fetchReport(this.currentOutwardNo);
    }
  },

  async loadOutwardNumbers() {
    try {
      this.outwardList = await Api.get('/api/dispatch-report/outward-numbers');
    } catch (err) {
      Toast.show(err.message || 'Failed to load outward numbers', 'error');
      this.outwardList = [];
    }
  },

  async loadAddresses() {
    try {
      this.addresses = await Api.get('/api/dispatch-addresses');
      const select = document.getElementById('dr-address-select');
      if (!select) return;

      if (!this.selectedAddressId || !this.addresses.some((a) => a.id === this.selectedAddressId)) {
        const def = this.addresses.find((a) => a.isDefault) || this.addresses[0];
        this.selectedAddressId = def ? def.id : null;
      }

      select.innerHTML = this.addresses
        .map((a) => {
          const label = `${a.name} — ${a.addressLine1}${a.addressLine2 ? ', ' + a.addressLine2 : ''}${a.isDefault ? ' (Default)' : ''}`;
          return `<option value="${a.id}" ${a.id === this.selectedAddressId ? 'selected' : ''}>${this.escapeHtml(label)}</option>`;
        })
        .join('');
    } catch (err) {
      Toast.show(err.message || 'Failed to load dispatch addresses', 'error');
    }
  },

  bindEvents() {
    const searchInput = document.getElementById('dr-outward-search');
    const clearBtn = document.getElementById('dr-outward-clear');
    const dropdown = document.getElementById('dr-outward-dropdown');
    const searchBtn = document.getElementById('dr-search-btn');
    const addressSelect = document.getElementById('dr-address-select');
    const editAddrBtn = document.getElementById('dr-edit-address-btn');
    const addAddrBtn = document.getElementById('dr-add-address-btn');
    const printBtn = document.getElementById('dr-print-btn');
    const exportBtn = document.getElementById('dr-export-btn');

    const renderDropdown = (query = '') => {
      if (!dropdown) return;
      const q = query.toLowerCase().trim();
      const matches = this.outwardList.filter((item) => {
        if (!q) return true;
        return (
          item.outwardNo.toLowerCase().includes(q) ||
          (item.partyName || '').toLowerCase().includes(q)
        );
      });

      if (matches.length === 0) {
        dropdown.innerHTML = '<div style="padding: 10px 14px; font-size: 13px; color: var(--neutral);">No matching outward numbers</div>';
      } else {
        dropdown.innerHTML = matches
          .map(
            (item) => `
          <div class="dr-outward-option" data-outward="${this.escapeHtml(item.outwardNo)}" style="padding: 8px 14px; cursor: pointer; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #f1f5f9;">
            <div>
              <strong style="font-size: 13.5px;">${this.escapeHtml(item.outwardNo)}</strong>
              <span style="color: var(--neutral); font-size: 12px; margin-left: 8px;">${this.escapeHtml(item.partyName || '')}</span>
            </div>
            <span style="font-size: 12px; color: var(--neutral);">${this.escapeHtml(this.formatDateSlash(item.outwardDate))} (${item.itemCount} item${item.itemCount > 1 ? 's' : ''})</span>
          </div>
        `
          )
          .join('');
      }

      dropdown.querySelectorAll('.dr-outward-option').forEach((el) => {
        el.onmouseenter = () => (el.style.background = '#F8FAFC');
        el.onmouseleave = () => (el.style.background = 'transparent');
        el.onclick = () => {
          const val = el.getAttribute('data-outward');
          searchInput.value = val;
          dropdown.style.display = 'none';
          this.fetchReport(val);
        };
      });
    };

    if (searchInput) {
      searchInput.onfocus = () => {
        renderDropdown(searchInput.value);
        dropdown.style.display = 'block';
      };
      searchInput.oninput = () => {
        renderDropdown(searchInput.value);
        dropdown.style.display = 'block';
      };
      searchInput.onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          dropdown.style.display = 'none';
          this.fetchReport(searchInput.value);
        }
      };
    }

    if (clearBtn) {
      clearBtn.onclick = () => {
        searchInput.value = '';
        searchInput.focus();
        renderDropdown('');
        dropdown.style.display = 'block';
      };
    }

    if (searchBtn) {
      searchBtn.onclick = () => {
        dropdown.style.display = 'none';
        this.fetchReport(searchInput.value);
      };
    }

    document.addEventListener('click', (e) => {
      if (dropdown && !searchInput.contains(e.target) && !dropdown.contains(e.target) && e.target !== clearBtn) {
        dropdown.style.display = 'none';
      }
    });

    if (addressSelect) {
      addressSelect.onchange = () => {
        this.selectedAddressId = addressSelect.value;
        if (this.currentOutwardNo) {
          this.fetchReport(this.currentOutwardNo);
        }
      };
    }

    if (editAddrBtn) {
      editAddrBtn.onclick = () => this.openAddressModal(true);
    }

    if (addAddrBtn) {
      addAddrBtn.onclick = () => this.openAddressModal(false);
    }

    if (printBtn) {
      printBtn.onclick = async () => {
        if (!this.currentReport) {
          Toast.show('Please search and load a Dispatch Report first', 'warning');
          return;
        }
        try {
          await window.api.previewDispatchReportPrint(this.currentReport.outwardNo, this.selectedAddressId);
        } catch (err) {
          Toast.show(`Print preview failed: ${err.message}`, 'error');
        }
      };
    }

    if (exportBtn) {
      exportBtn.onclick = () => this.openExportModal();
    }
  },

  openExportModal() {
    if (!this.currentReport) {
      Toast.show('Please search and load a Dispatch Report first', 'warning');
      return;
    }

    const outwardNo = this.currentReport.outwardNo;
    let chosenFormat = 'excel';

    Modal.open({
      title: 'Export Dispatch Report',
      bodyHtml: `
        <div style="font-size: 13.5px; color: var(--secondary); margin-bottom: 16px;">
          Choose the export format for Outward No <strong>${this.escapeHtml(outwardNo)}</strong>:
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 8px;">
          <div id="dr-format-card-excel" style="border: 2px solid var(--primary); background: #F0F4FF; border-radius: var(--radius-md); padding: 18px 16px; cursor: pointer; text-align: center; transition: all 0.15s;">
            <div style="font-weight: 700; color: var(--secondary); font-size: 14.5px;">Excel (.xlsx)</div>
            <div style="font-size: 11.5px; color: var(--neutral); margin-top: 4px;">Standard dispatch workbook</div>
          </div>
          <div id="dr-format-card-pdf" style="border: 2px solid var(--border); background: #FFFFFF; border-radius: var(--radius-md); padding: 18px 16px; cursor: pointer; text-align: center; transition: all 0.15s;">
            <div style="font-weight: 700; color: var(--secondary); font-size: 14.5px;">PDF Document (.pdf)</div>
            <div style="font-size: 11.5px; color: var(--neutral); margin-top: 4px;">Print-ready A4 document</div>
          </div>
        </div>
      `,
      confirmText: 'Export Now',
      onConfirm: async () => {
        try {
          if (chosenFormat === 'pdf') {
            const res = await window.api.exportDispatchReportPdf(outwardNo, this.selectedAddressId);
            if (res && !res.canceled) {
              Toast.show('Dispatch Report A4 PDF exported successfully', 'success');
              return true;
            }
          } else {
            const res = await window.api.exportDispatchReport(outwardNo, this.selectedAddressId);
            if (res && !res.canceled) {
              Toast.show('Dispatch Report Excel exported successfully', 'success');
              return true;
            }
          }
        } catch (err) {
          Toast.show(`Export failed: ${err.message}`, 'error');
          return false;
        }
      },
    });

    const cardExcel = document.getElementById('dr-format-card-excel');
    const cardPdf = document.getElementById('dr-format-card-pdf');
    if (cardExcel && cardPdf) {
      cardExcel.onclick = () => {
        chosenFormat = 'excel';
        cardExcel.style.borderColor = 'var(--primary)';
        cardExcel.style.background = '#F0F4FF';
        cardPdf.style.borderColor = 'var(--border)';
        cardPdf.style.background = '#FFFFFF';
      };
      cardPdf.onclick = () => {
        chosenFormat = 'pdf';
        cardPdf.style.borderColor = 'var(--primary)';
        cardPdf.style.background = '#F0F4FF';
        cardExcel.style.borderColor = 'var(--border)';
        cardExcel.style.background = '#FFFFFF';
      };
    }
  },

  async fetchReport(outwardNo) {
    const trimmed = String(outwardNo || '').trim();
    const preview = document.getElementById('dr-preview-container');
    const printBtn = document.getElementById('dr-print-btn');
    const exportBtn = document.getElementById('dr-export-btn');

    if (!trimmed) {
      Toast.show('Please enter an Outward No', 'warning');
      return;
    }

    this.currentOutwardNo = trimmed;
    if (preview) {
      preview.innerHTML = '<div style="text-align: center; padding: 30px; color: var(--neutral);">Loading Dispatch Report...</div>';
    }

    try {
      const qs = new URLSearchParams({ outwardNo: trimmed });
      if (this.selectedAddressId) qs.set('addressId', this.selectedAddressId);
      const report = await Api.get(`/api/dispatch-report?${qs.toString()}`);
      this.currentReport = report;
      this.renderReportPreview(report);
      if (printBtn) printBtn.disabled = false;
      if (exportBtn) exportBtn.disabled = false;
    } catch (err) {
      this.currentReport = null;
      if (printBtn) printBtn.disabled = true;
      if (exportBtn) exportBtn.disabled = true;
      if (preview) {
        preview.innerHTML = `<div style="text-align: center; padding: 30px; color: var(--danger);">${this.escapeHtml(err.message || 'Dispatch report not found')}</div>`;
      }
    }
  },

  renderReportPreview(report) {
    const preview = document.getElementById('dr-preview-container');
    if (!preview) return;

    const from = report.dispatchFrom || {};
    const to = report.deliveryTo || {};
    const items = report.items || [];

    let rowsHtml = '';
    items.forEach((item, itemIdx) => {
      const bomItems = item.bomItems && item.bomItems.length > 0 ? item.bomItems : [null];
      const isLastItem = itemIdx === items.length - 1;

      bomItems.forEach((b, bIdx) => {
        const isFirst = bIdx === 0;
        const isLastBomOfItem = bIdx === bomItems.length - 1;
        const groupBorder = isLastBomOfItem && !isLastItem ? 'border-bottom: 2px solid var(--border);' : '';

        rowsHtml += `
          <tr>
            <td style="${groupBorder} font-weight: ${isFirst ? '600' : '400'};">${isFirst ? item.srNo : ''}</td>
            <td style="${groupBorder} font-weight: ${isFirst ? '600' : '400'};">${isFirst ? this.escapeHtml(item.dispatchItem) : ''}</td>
            <td style="${groupBorder} font-weight: ${isFirst ? '700' : '400'}; font-family: var(--font-mono);">${isFirst ? this.escapeHtml(Format.number(item.qty)) : ''}</td>
            <td style="${groupBorder}">${b ? b.srNo : ''}</td>
            <td style="${groupBorder}">${b ? this.escapeHtml(b.bomItem) : '-'}</td>
            <td style="${groupBorder} font-weight: 600; font-family: var(--font-mono);">${b ? this.escapeHtml(Format.number(b.useQty)) : '-'}</td>
            <td style="${groupBorder}">${b ? `<span class="badge badge-neutral">${this.escapeHtml(b.unit)}</span>` : '-'}</td>
            <td style="${groupBorder} font-family: var(--font-mono);">${b ? this.escapeHtml(b.refNo) : '-'}</td>
            <td style="${groupBorder}">${b ? this.escapeHtml(this.formatDateSlash(b.date) || '-') : '-'}</td>
          </tr>
        `;
      });
    });

    preview.innerHTML = `
      <!-- Header Summary Cards -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 20px;">
        <div class="card" style="padding: 16px 20px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--neutral); margin-bottom: 8px;">Dispatch From</div>
          <div style="font-size: 15px; font-weight: 700; color: var(--secondary);">${this.escapeHtml(from.name || '-')}</div>
          <div style="font-size: 13px; color: var(--neutral); margin-top: 4px;">${this.escapeHtml(from.addressLine1 || '')}</div>
          ${from.addressLine2 ? `<div style="font-size: 13px; color: var(--neutral);">${this.escapeHtml(from.addressLine2)}</div>` : ''}
        </div>

        <div class="card" style="padding: 16px 20px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--neutral); margin-bottom: 8px;">Delivery To</div>
          <div style="font-size: 15px; font-weight: 700; color: var(--secondary);">${this.escapeHtml(to.name || '-')}</div>
          ${to.address ? `<div style="font-size: 13px; color: var(--neutral); margin-top: 4px;">${this.escapeHtml(to.address)}</div>` : ''}
        </div>

        <div class="card" style="padding: 16px 20px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--neutral); margin-bottom: 8px;">Invoice Details</div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <span style="font-size: 13px; color: var(--neutral);">Invoice No</span>
            <strong style="font-size: 14px; font-family: var(--font-mono); color: var(--secondary);">${this.escapeHtml(report.outwardNo)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span style="font-size: 13px; color: var(--neutral);">Invoice Date</span>
            <strong style="font-size: 14px; color: var(--secondary);">${this.escapeHtml(this.formatDateSlash(report.invoiceDate) || '-')}</strong>
          </div>
        </div>
      </div>

      <!-- Clean StockFlow Table -->
      <div class="card" style="padding: 0; overflow: hidden; border: 1px solid var(--border); box-shadow: var(--shadow-sm);">
        <div style="padding: 14px 20px; border-bottom: 1px solid var(--border); background: var(--surface); display: flex; justify-content: space-between; align-items: center;">
          <h3 class="card-title" style="font-size: 15px; margin: 0;">Dispatched Items &amp; BOM Consumption</h3>
          <span style="font-size: 12.5px; color: var(--neutral);">${items.length} item${items.length === 1 ? '' : 's'}</span>
        </div>
        <div style="overflow-x: auto;">
          <table class="records-outward-table" style="width: 100%;">
            <thead>
              <tr>
                <th>SR NO</th>
                <th>DISPATCH ITEM</th>
                <th>QTY</th>
                <th>SR NO</th>
                <th>BOM ITEM</th>
                <th>USE QTY</th>
                <th>UNIT</th>
                <th>INWARD NO</th>
                <th>DATE</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || '<tr><td colspan="9" style="padding: 24px; color: var(--neutral);">No dispatch items found.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  openAddressModal(isEdit) {
    const current = isEdit ? this.addresses.find((a) => a.id === this.selectedAddressId) : null;
    if (isEdit && !current) {
      Toast.show('No address selected to edit', 'warning');
      return;
    }

    Modal.open({
      title: isEdit ? 'Edit Dispatch From Address' : 'Add New Dispatch From Address',
      bodyHtml: `
        <form id="dr-address-form">
          <div class="form-group">
            <label class="form-label">Company / Sender Name</label>
            <input type="text" name="name" class="form-control" value="${current ? this.escapeHtml(current.name) : ''}" placeholder="e.g. FINETECH ENGINEERS" required>
          </div>
          <div class="form-group">
            <label class="form-label">Address Line 1</label>
            <input type="text" name="addressLine1" class="form-control" value="${current ? this.escapeHtml(current.addressLine1) : ''}" placeholder="e.g. 65 GVMM Odhav ring road" required>
          </div>
          <div class="form-group">
            <label class="form-label">Address Line 2 (City / State)</label>
            <input type="text" name="addressLine2" class="form-control" value="${current ? this.escapeHtml(current.addressLine2 || '') : ''}" placeholder="e.g. Ahmedabad">
          </div>
          <div class="form-group" style="display: flex; align-items: center; gap: 8px; margin-top: 8px;">
            <input type="checkbox" id="dr-addr-default" name="isDefault" ${!current || current.isDefault ? 'checked' : ''}>
            <label for="dr-addr-default" style="margin: 0; cursor: pointer;">Set as default address for all dispatches</label>
          </div>
        </form>
      `,
      confirmText: isEdit ? 'Save Address' : 'Add Address',
      onConfirm: async () => {
        const form = document.getElementById('dr-address-form');
        const payload = {
          name: form.name.value.trim(),
          addressLine1: form.addressLine1.value.trim(),
          addressLine2: form.addressLine2.value.trim() || null,
          isDefault: Boolean(form.isDefault.checked),
        };

        if (!payload.name || !payload.addressLine1) {
          Toast.show('Name and Address Line 1 are required', 'error');
          return false;
        }

        if (isEdit) {
          const updated = await Api.patch(`/api/dispatch-addresses/${current.id}`, {
            ...payload,
            version: current.version,
          });
          this.selectedAddressId = updated.id;
          Toast.show('Dispatch address updated', 'success');
        } else {
          const created = await Api.post('/api/dispatch-addresses', payload);
          this.selectedAddressId = created.id;
          Toast.show('New dispatch address saved', 'success');
        }

        await this.loadAddresses();
        if (this.currentOutwardNo) {
          await this.fetchReport(this.currentOutwardNo);
        }
        return true;
      },
    });
  },
};
