const preferences = {
  read(key) {
    try {
      return JSON.parse(localStorage.getItem('qrgfinder.v1.' + key));
    } catch {
      return null;
    }
  },
  save(key, value) {
    try {
      localStorage.setItem('qrgfinder.v1.' + key, JSON.stringify(value));
    } catch {
      // La aplicación sigue funcionando si el navegador bloquea el almacenamiento.
    }
  },
  saveFilters() {
    const values = {};
    for (const field of document.querySelectorAll('#filtersBody input')) {
      values[field.id] = field.value;
    }
    this.save('filters', {values});
  },
  init() {
    const filters = this.read('filters');
    for (const field of document.querySelectorAll('#filtersBody input')) {
      const value = filters?.values?.[field.id];
      if (typeof value === 'string') field.value = value;
      field.addEventListener('input', () => this.saveFilters());
      field.addEventListener('change', () => this.saveFilters());
    }
    const ids = ['matchMode', 'beforeMinutes', 'afterMinutes', 'locatorInput',
      'srcIlg', 'srcEibi', 'srcAoki', 'srcHfcc', ...Object.values(COLUMN_CHECKBOX_IDS)];
    for (const id of ids) {
      const field = document.getElementById(id);
      const value = this.read(id);
      if (field.type === 'checkbox') {
        if (typeof value === 'boolean') field.checked = value;
        field.addEventListener('change', () => this.save(id, field.checked));
        continue;
      }
      const valid = text => {
        if (typeof text !== 'string') return false;
        if (id === 'matchMode') return Array.from(field.options).some(o => o.value === text);
        if (id === 'locatorInput') return text.length <= field.maxLength;
        return /^\d+$/.test(text) && +text >= +field.min && +text <= +field.max;
      };
      if (valid(value)) field.value = value;
      const save = () => {
        if (valid(field.value)) this.save(id, id === 'locatorInput' ? field.value.toUpperCase() : field.value);
      };
      field.addEventListener('input', save);
      field.addEventListener('change', save);
    }
    const collapsed = this.read('collapsed') === true;
    document.getElementById('filtersBody').classList.toggle('collapsed', collapsed);
    document.getElementById('toggleFiltersBtn').textContent = collapsed ? 'Mostrar filtros' : 'Ocultar filtros';
    document.getElementById('map').classList.toggle('light', this.read('light') === true);
  }
};
