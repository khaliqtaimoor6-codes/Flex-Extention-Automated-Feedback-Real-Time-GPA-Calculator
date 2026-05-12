/**
 * ui/chartManager.js
 * 
 * Purpose: Renders lightweight, zero-dependency SVG GPA analytics charts natively.
 * Architecture: ES6 Module. Avoids heavy external libraries like Chart.js to perfectly comply 
 * with Manifest V3 CSP rules and preserve extension memory footprint.
 */

// Registry to track active charts and strictly prevent memory leaks by destroying old instances
const activeChartInstances = new Map();

/**
 * Custom Lightweight SVG Charting Engine.
 */
class FFChart {
    constructor(containerId, dataConfig) {
        this.containerId = containerId;
        this.container = document.getElementById(containerId);
        this.dataConfig = dataConfig; // { labels: [], datasets: [ { name, data, type } ] }
        this.svg = null;
        this.tooltip = null;
        this.resizeHandler = this.render.bind(this);
    }

    /**
     * Initializes the DOM elements and event listeners safely.
     */
    init() {
        if (!this.container) {
            console.error(`[GPA Charts] Cannot initialize chart: Container #${this.containerId} not found.`);
            return;
        }

        // Apply base wrapper class explicitly
        this.container.classList.add('ff-chart-wrapper');

        // Create detached tooltip
        this.tooltip = document.createElement('div');
        this.tooltip.className = 'ff-chart-tooltip';
        this.container.appendChild(this.tooltip);

        // Responsive resizing
        window.addEventListener('resize', this.resizeHandler);

        this.render();
    }

    /**
     * Cleans up all DOM nodes and event listeners to absolutely prevent memory leaks.
     */
    destroy() {
        window.removeEventListener('resize', this.resizeHandler);
        if (this.container) {
            this.container.innerHTML = ''; // Wipe DOM completely
            this.container.classList.remove('ff-chart-wrapper');
        }
        this.svg = null;
        this.tooltip = null;
        console.debug(`[GPA Charts] Chart instance for #${this.containerId} successfully destroyed.`);
    }

    /**
     * Calculates mathematical mapping from GPA scales (0.0 to 4.0) to SVG pixel coordinates.
     */
    render() {
        if (!this.container) return;

        // Wipe previous SVG if it exists (for rerenders)
        const oldSvg = this.container.querySelector('svg');
        if (oldSvg) oldSvg.remove();

        // Dynamically measure container
        const rect = this.container.getBoundingClientRect();
        const width = rect.width || 600;
        const height = rect.height || 300;
        
        const padding = { top: 30, right: 30, bottom: 40, left: 40 };
        const graphWidth = width - padding.left - padding.right;
        const graphHeight = height - padding.top - padding.bottom;

        // Mathematical mappings
        const maxY = 4.0; 
        const minY = 0.0;
        
        const scaleX = (index) => padding.left + (index * (graphWidth / Math.max(1, this.dataConfig.labels.length - 1)));
        const scaleY = (val) => height - padding.bottom - ((val - minY) / (maxY - minY)) * graphHeight;

        // Base SVG String Array
        let svgContent = `<svg class="ff-chart-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">`;

        // 1. Draw horizontal grid lines and Y-axis text
        const ySteps = [0, 1.0, 2.0, 3.0, 4.0];
        ySteps.forEach(step => {
            const y = scaleY(step);
            // Grid line
            svgContent += `<line x1="${padding.left}" y1="${y}" x2="${width - padding.right}" y2="${y}" class="ff-chart-grid-line"></line>`;
            // Y-axis label
            svgContent += `<text x="${padding.left - 10}" y="${y + 4}" class="ff-chart-text" text-anchor="end">${step.toFixed(1)}</text>`;
        });

        // 2. Draw X-axis text (Semesters)
        this.dataConfig.labels.forEach((label, index) => {
            const x = scaleX(index);
            // Angle text slightly if there are many semesters to prevent overlapping
            const angle = this.dataConfig.labels.length > 5 ? -30 : 0;
            const yOffset = this.dataConfig.labels.length > 5 ? 25 : 20;
            
            svgContent += `<text x="${x}" y="${height - padding.bottom + yOffset}" class="ff-chart-text" text-anchor="middle" transform="rotate(${angle}, ${x}, ${height - padding.bottom + yOffset})">${label}</text>`;
        });

        // 3. Draw dataset paths (The actual lines)
        this.dataConfig.datasets.forEach((dataset, datasetIdx) => {
            if (!dataset.data || dataset.data.length === 0) return;

            const firstDefinedIndex = dataset.data.findIndex(value => value !== null && value !== undefined);
            if (firstDefinedIndex === -1) return;

            let pathD = `M ${scaleX(firstDefinedIndex)} ${scaleY(dataset.data[firstDefinedIndex])}`;
            for (let i = firstDefinedIndex + 1; i < dataset.data.length; i++) {
                if (dataset.data[i] !== null && dataset.data[i] !== undefined) {
                    pathD += ` L ${scaleX(i)} ${scaleY(dataset.data[i])}`;
                }
            }

            // Assign specific CSS classes based on dataset name/type for animations
            let pathClass = 'ff-chart-path';
            if (dataset.type === 'projected') pathClass += ' ff-path-projected';
            else if (dataset.name.toLowerCase().includes('cgpa')) pathClass += ' ff-path-cgpa';
            else pathClass += ' ff-path-sgpa';

            svgContent += `<path d="${pathD}" class="${pathClass}"></path>`;
        });

        // 4. Draw data points (Dots for hovering)
        // Drawn last so they sit on top of the lines in the Z-index
        this.dataConfig.datasets.forEach((dataset, datasetIdx) => {
            let color = dataset.name.toLowerCase().includes('cgpa') ? '#10b981' : '#3b82f6';
            if (dataset.type === 'projected') color = '#8b5cf6';

            dataset.data.forEach((val, i) => {
                if (val !== null && val !== undefined) {
                    const cx = scaleX(i);
                    const cy = scaleY(val);
                    // Animation delay staggering based on X position
                    const delay = (i * 0.1).toFixed(2);
                    
                    svgContent += `<circle cx="${cx}" cy="${cy}" r="4" fill="${color}" stroke="#18181b" stroke-width="2" class="ff-chart-point" style="animation-delay: ${delay}s" data-val="${val}" data-lbl="${this.dataConfig.labels[i]}" data-name="${dataset.name}"></circle>`;
                }
            });
        });

        svgContent += `</svg>`;
        
        // Render to DOM safely using insertAdjacentHTML to keep tooltip intact
        this.container.insertAdjacentHTML('afterbegin', svgContent);
        this.svg = this.container.querySelector('svg');

        // 5. Attach safe hover listeners for dynamic tooltips
        this.attachPointListeners();
    }

    /**
     * Isolates event listeners for hover tooltips.
     */
    attachPointListeners() {
        if (!this.svg) return;

        const points = this.svg.querySelectorAll('.ff-chart-point');
        points.forEach(pt => {
            pt.addEventListener('mouseover', (e) => {
                if (!this.tooltip) return;
                const bbox = this.container.getBoundingClientRect();
                const ptBbox = pt.getBoundingClientRect();
                
                // Calculate position relative to container
                const left = ptBbox.left - bbox.left + (ptBbox.width / 2);
                const top = ptBbox.top - bbox.top - 10;

                const name = pt.getAttribute('data-name');
                const lbl = pt.getAttribute('data-lbl');
                const val = parseFloat(pt.getAttribute('data-val')).toFixed(2);

                this.tooltip.innerHTML = `
                    <div class="ff-tooltip-title">${lbl}</div>
                    <div class="ff-tooltip-value" style="color: ${pt.getAttribute('fill')}">${name}: ${val}</div>
                `;
                
                this.tooltip.style.left = `${left}px`;
                this.tooltip.style.top = `${top}px`;
                this.tooltip.classList.add('visible');
            });

            pt.addEventListener('mouseout', () => {
                if (this.tooltip) this.tooltip.classList.remove('visible');
            });
        });
    }
}

// ============================================================================
// Public APIs
// ============================================================================

/**
 * Main export to safely orchestrate chart rendering.
 * Destroys existing instances before painting new ones to prevent memory bloat/DOM duplication.
 * 
 * @param {string} containerId - The hard HTML ID of the wrapper div
 * @param {Object} dataConfig - Data layout to map
 */
export function renderAnalyticsChart(containerId, dataConfig) {
    console.debug(`[GPA Charts] Requested render for #${containerId}`);

    // Stop Memory Leak: Destroy previous identical chart instance if it exists
    if (activeChartInstances.has(containerId)) {
        const oldChart = activeChartInstances.get(containerId);
        oldChart.destroy();
        activeChartInstances.delete(containerId);
    }

    // Initialize and store new chart
    const newChart = new FFChart(containerId, dataConfig);
    newChart.init();
    activeChartInstances.set(containerId, newChart);
}

/**
 * Manually destructs all charts across the page instantly.
 * Useful when navigating away or unmounting the overarching UI.
 */
export function destroyAllCharts() {
    activeChartInstances.forEach(chart => chart.destroy());
    activeChartInstances.clear();
    console.debug("[GPA Charts] All chart instances garbage collected.");
}

/*
========================================================================
SAMPLE TEST DATA EXAMPLE
========================================================================

// Example usage to be implemented later in UI controllers:
import { renderAnalyticsChart } from './chartManager.js';

const trendData = {
    labels: ['Fall 22', 'Spring 23', 'Fall 23', 'Spring 24 (Proj)'],
    datasets: [
        {
            name: 'SGPA',
            data: [3.1, 2.7, 3.4, 3.8],
            type: 'historical'
        },
        {
            name: 'CGPA',
            data: [3.1, 2.9, 3.1, null], 
            type: 'historical'
        },
        {
            name: 'Projected CGPA',
            data: [null, null, 3.1, 3.33], 
            type: 'projected' // Renders as dotted lines visually
        }
    ]
};

// Will seamlessly spin up or override `<div id="gpa-chart-render-target"></div>`
// renderAnalyticsChart('gpa-chart-render-target', trendData);
*/