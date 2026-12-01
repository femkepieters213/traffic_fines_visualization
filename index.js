const {
  select,
  csv,
  extent,
  scaleTime,
  scaleBand,
  axisBottom,
  axisLeft,
  timeFormat,
  scaleOrdinal,
  schemeCategory10,
  timeMinute,
  ascending,
  zoom,
} = d3;

const svg = select('.chartArea svg'); // het SVG element uit onze HTML selecteren
const width = +svg.attr('width'); // breedte van het SVG element ophalen

// hoogte van de filter bepalen
const controlsHeight =
  document.querySelector('.controls').offsetHeight;

// beschikbare hoogte van het scherm gebruiken
const height = window.innerHeight - controlsHeight - 20;

svg.attr('height', height);


const tooltip = select('body') // tooltip maken voor extra info bij hover
  .append('div') // informatievenster
  .attr('class','eventTooltip')
  .style('visibility','hidden');

// marges rond de visualisatie bepalen
const margin = {
  top: 50,
  right: 40,
  bottom: 70,
  left: 120,
};

// gebied waarin we effectief kunnen tekenen
const innerWidth = width - margin.left - margin.right;
const innerHeight = height - margin.top - margin.bottom;

// de dataset inladen + bewerkingen binnen de data
csv('data_sample_1000.csv').then((data) => {
  // timestamps omzetten van tekst naar datum
  data.forEach((d) => {
    d.timestamp = new Date(d.timestamp.replace(' ', 'T'));
  });

  // informatie per case bijhouden
  const caseInfo = new Map();

  data.forEach((d) => {
    const caseName = d.CASE_concept_name;

    // wanneer we de case nog niet hebben gezien
    if (!caseInfo.has(caseName)) {
      caseInfo.set(caseName, {
        start: d.timestamp,
        end: d.timestamp,
        eventCount: 0,
      });
    }

    const info = caseInfo.get(caseName);
    info.eventCount += 1;

    // kijken of dit event vroeger plaatsvindt dan het huidige eerste
    if (d.timestamp < info.start) {
      info.start = d.timestamp;
    }

    // kijken of dit event later plaatsvindt dan het huidige laatste
    if (d.timestamp > info.end) {
      info.end = d.timestamp;
    }
  });


  // START EN END EVENTS IDENTIFICEREN

  const startEvents = new Set();
  const endEvents = new Set();

  const firstEventPerCase = new Map();
  const lastEventPerCase = new Map();

  data.forEach((d) => {
    const caseName = d.CASE_concept_name;

    const first = firstEventPerCase.get(caseName);
    const last = lastEventPerCase.get(caseName);

    // Eerste event van iedere case

    if (!first || d.timestamp < first.timestamp) {
      firstEventPerCase.set(caseName, d);
    }

    // Laatste event van iedere case
    
    if (!last || d.timestamp > last.timestamp) {
      lastEventPerCase.set(caseName,d);
    }
  });

  firstEventPerCase.forEach((d) => {
    startEvents.add(d);
  })

  lastEventPerCase.forEach((d) => {
    endEvents.add(d);
  });


  // ACTIVITY SEQUENCE PER CASE

  const eventsByCase = new Map();

  data.forEach((d) => {
    const caseName = d.CASE_concept_name;

    if (!eventsByCase.has(caseName)) {
      eventsByCase.set(caseName, []);
    }

    eventsByCase.get(caseName).push(d);
  });

  eventsByCase.forEach((events) => {
    events.sort((a,b) =>
      d3.ascending(a.timestamp, b.timestamp)
    );
  });

  // UNIQUE ACTIVITIES PER CASE

  const activitiesByCase =  new Map();

  eventsByCase.forEach((events, caseName) => {
    activitiesByCase.set(
      caseName,
      new Set(
        events.map(event => event.activity_id)
      )
    );
  });

  // X-AS SETTINGS

  // time mode settings (welke timestamp we gebruiken)
  let timeMode = 'absolute';
  const xValue = (d) => {
    if (timeMode === 'relative') {
      const caseStart = caseInfo.get(d.CASE_concept_name).start;
      const elapsedTime = d.timestamp - caseStart;
      return new Date(elapsedTime);
    }
    return d.timestamp;
  };

  // bepalen welke ons eerste en laatste timestamp is
  const xDomain = extent(data, xValue);
  // tijdsschaal maken voor de x-as
  const xScale = scaleTime()
    .domain(xDomain)
    .range([0, innerWidth]);

  // Y-AS SETTINGS

  // bepalen welke variabele op de y-as komt
  const yValue = (d) => d.CASE_concept_name;

  // alle unieke cases uit de dataset verzamelen
  const cases = Array.from(new Set(data.map(yValue)));

  // cases sorteren volgens opties
  const sortCases = (sortType, direction = 'ascending') => {

  const multiplier = direction === 'descending' ? -1 : 1;

  return [...cases].sort((caseA, caseB) => {

    const infoA = caseInfo.get(caseA);
    const infoB = caseInfo.get(caseB);

    let comparison = 0;

    // SORT BY CASE DURATION
    if (sortType === 'duration') {
      const durationA = infoA.end - infoA.start;
      const durationB = infoB.end - infoB.start;

      comparison = ascending(durationA, durationB);
    }

    // SORT BY START TIME
    else if (sortType === 'startTime') {
      comparison = ascending(infoA.start, infoB.start);
    }

    // SORT BY NUMBER OF EVENTS
    else if (sortType === 'eventCount') {
      comparison = ascending(
        infoA.eventCount,
        infoB.eventCount
      );
    }

    // Use start time when values are equal
    if (comparison === 0) {
      return ascending(infoA.start, infoB.start);
    }

    return comparison * multiplier;
  });
};

  // een schaal maken voor de cases op de y-as
  const yScale = scaleBand()
    .domain(sortCases('startTime'))
    .range([0, innerHeight]);

  const getZoomCaseLabels = (zoomedyScale) => {
    const visibleCases = zoomedyScale
      .domain()
      .filter((caseName) => {
        const y =
          zoomedyScale(caseName) + 
          zoomedyScale.bandwidth() / 2;

        return y >= 0 && y <= innerHeight;
      });
    
    const minimumRowHeight = 10;

    if (
      zoomedyScale.bandwidth() >= minimumRowHeight
    ) {
      return visibleCases;
    }

    return [];
  };


  //const getVisibleCaseLabels = () => {
    //const currentCases = yScale.domain();
    //const maxLabels = 20;
    //const labelStep = Math.ceil(currentCases.length / maxLabels);

    //return currentCases.filter((d, i) => i % labelStep === 0);
  //};

  // bepalen welke kolom de activiteit bevat
  const activityValue = (d) => d.activity_id;

  // alle unieke activiteiten uit de dataset verzamelen
  const activities = Array.from(
    new Set(data.map(activityValue)),
  );

  // kleurschaal maken voor de activiteiten
  const colorScale = scaleOrdinal()
    .domain(activities)
    .range(schemeCategory10);

  // set om activiteiten in te bewaren
  const selectedActivities = new Set();


  // acitivity match mode
  let activityMatchMode = 'any';

  // CHECK WHETHER A CASE MATCHES THE ACTIVITY SELECTION
  function caseMatchesActivities(caseName) {
    
    // no selected activities means no activity restriction
    if (selectedActivities.size === 0) {
      return true;
    }

    // retrieve activities occuring in this case
    const caseActivities =
      activitiesByCase.get(caseName);

    if (!caseActivities) {
      return false;
    }

    // convert selected activities into an array
    const selected =
      Array.from(selectedActivities);

    // ALL: every selected activity must occur
    if(activityMatchMode === 'all') {
      return selected.every(activity => caseActivities.has(activity));
    }

    // ANY: at least one selected activity must occur
    return selected.some(activity => caseActivities.has(activity));
  }

  const legend = select('#activityLegend');

  const legendItems = legend
    .selectAll('.legendItem')
    .data(activities)
    .enter()
    .append('div')
    .attr('class', 'legendItem');

  const legendDots = legendItems
    .append('svg')
    .attr('width', 14)
    .attr('height', 14);

  legendDots
    .append('circle')
    .attr('cx', 7)
    .attr('cy', 7)
    .attr('r', 5)
    .attr('fill', (d) => colorScale(d));
  
  legendItems
    .append('span')
    .attr('class', 'legendLabel')
    .text((d) => d);

  // CASE AND EVENT COUNTS PER ACTIVITY
  const legendCounts = legendItems
    .append('span')
    .attr('class', 'activityCounts')
    .text('0 / 0');

  // GROEP WAARIN WE DE VISUALISATIE GAAN TEKENEN
  const g = svg
    .append('g')
    .attr(
      'transform',
      `translate(${margin.left},${margin.top})`,
    );

  // gebied voor de zoominteractie
  svg
    .append('defs')
    .append('clipPath')
    .attr('id', 'plotClip')
    .append('rect')
    .attr('width', innerWidth)
    .attr('height', innerHeight);

  const plotGroup = g
    .append('g');

  plotGroup.node().style.clipPath = 'url(#plotClip)';

  plotGroup
    .append('rect')
    .attr('width', innerWidth)
    .attr('height', innerHeight)
    .style('fill', 'transparent');


  // we maken een groep voor de x-as + scalen deze + formatting
  // X-as label formatting

  const getTimeTickFormat = () => {
    if (timeMode === 'relative') {
      return (d) => {
        const days =
          d.getTime() / (1000 * 60 * 60 * 24);
        
        return days.toFixed(0) + 'd';
      };
    }

    return timeFormat('%b %Y');
  };

  const xAxisGroup = g
  .append('g')
  .attr('transform', `translate(0,${innerHeight})`)
  .call(
    axisBottom(xScale).tickFormat(getTimeTickFormat()),
  );

  // we maken een groep voor de y-as (formatting gebeurt bij style)
  const yAxisGroup = g
    .append('g')
    .call(
      axisLeft(yScale)
        .tickValues([])
    );

    yAxisGroup
    .select('.domain')
    .attr('d',`M0.5,0V${innerHeight}`);
        

  // voor ieder event in de dataset een cirkel maken
  const circles = plotGroup
    .selectAll('circle')
    .data(data)
    .enter()
    .append('circle')
    .attr('class', 'eventCircle')

    .attr('cx', (d) => xScale(xValue(d))) // x-positie van de cirkels
    .attr(
      'cy',
      (d) => yScale(yValue(d)) + yScale.bandwidth() / 2,
    ) // y-positie
    .attr('r', 2)
    .attr('fill', (d) => colorScale(activityValue(d)))

    // hover-over activeren
    .on('mouseover', function (d) {

  const caseName = d.CASE_concept_name;
  const info = caseInfo.get(caseName);
  const caseEvents = eventsByCase.get(caseName);

  // CASE DURATION IN DAYS

  const duration =
    (info.end - info.start) / (1000 * 60 * 60 * 24);

  // TIME SINCE CASE START

  const relativeDays =
    (d.timestamp - info.start) / (1000 * 60 * 60 * 24);

  // FADE OTHER CASES

  circles.attr('opacity', event =>
    event.CASE_concept_name === caseName ? 1 : 0.15
  );

  // ESCAPE VALUES USED IN HTML

  const escapeHTML = value =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');


  // format time between consecutive events
  function formatTimeDifference(milliseconds) {
    
    const seconds = milliseconds / 1000;
    const minutes = seconds / 60;
    const hours = minutes / 60;
    const days = hours / 24;

    function formatValue(value, unit, decimals) {

    const rounded = Number(
      value.toFixed(decimals)
    );

    return `${rounded} ${unit}${rounded === 1 ? '' : 's'}`;

  }

  if (seconds < 60) {
    return formatValue(seconds, 'second', 1);
  }

  if (minutes < 60) {
    return formatValue(minutes, 'minute', 1);
  }

  if (hours < 24) {
    return formatValue(hours, 'hour', 1);
  }

  return formatValue(days, 'day', 1);

  }


  // ACTIVITY SEQUENCE WITH TIME DIFFERENCES

  const sequenceHTML = caseEvents
    .map((event, index) => {

    // DISPLAY CURRENT EVENT

      const eventHTML = `
        <div class="tooltipSequenceItem">

          <span class="tooltipDot"
          style="background:${colorScale(event.activity_id)}">
          </span>

          <span>${escapeHTML(event.activity_id)}</span>

        </div>
      `;


    // NO TIME DIFFERENCE AFTER THE LAST EVENT
      if (index === caseEvents.length - 1) {
        return eventHTML;
      }

    // RETRIEVE THE NEXT EVENT
      const nextEvent = caseEvents[index + 1];

    // CALCULATE TIME DIFFERENCE
      const timeDifference =
        nextEvent.timestamp - event.timestamp;

    // FORMAT TIME DIFFERENCE
      const formattedTime =
        formatTimeDifference(timeDifference);

    // DISPLAY TIME DIFFERENCE
      const timeHTML = `
        <div class="tooltipSequenceTime">

          <span class="tooltipSequenceConnector"></span>
          <span>${formattedTime}</span>

        </div>
      `;

      return eventHTML + timeHTML;
    })
    .join('');


  // UPDATE TOOLTIP

  tooltip
    .html(`
      <div class="tooltipSubtitle">Case details</div>

      <div class="tooltipCaseId">
        Case ${escapeHTML(caseName)}
      </div>

      <div class="tooltipDivider"></div>

      <div class="tooltipSubtitle">Selected event</div>

      <div class="tooltipEvent">
        <span class="tooltipDot"
          style="background:${colorScale(d.activity_id)}">
        </span>
        ${escapeHTML(d.activity_id)}
      </div>

      <div class="tooltipDate">
        ${timeFormat('%d %b %Y, %H:%M')(d.timestamp)}
      </div>

      <div class="tooltipDate">
        Time since case start:
        ${relativeDays.toFixed(1)} days
      </div>

      <div class="tooltipStats">
        <div class="tooltipStat">
          <div class="tooltipStatLabel">Case duration</div>
          <div class="tooltipStatValue">
            ${duration.toFixed(1)} days
          </div>
        </div>

        <div class="tooltipStat">
          <div class="tooltipStatLabel">Number of events</div>
          <div class="tooltipStatValue">
            ${info.eventCount}
          </div>
        </div>
      </div>

      <div class="tooltipDivider"></div>

      <div class="tooltipSectionTitle">
        Activity sequence
      </div>

      ${sequenceHTML}
    `);

      // POSITION TOOLTIP WITHIN CHART AREA
      const tooltipNode = tooltip.node();
      const chartRect = document
        .querySelector('.chartArea')
        .getBoundingClientRect();
      
      const controlsRect = document
        .querySelector('.controls')
        .getBoundingClientRect();
      
      const offset = 12;
      const padding = 8;

      const mouseX = d3.event.clientX;
      const mouseY = d3.event.clientY;

      // available boundaries
      const minLeft = Math.max(chartRect.left, 0) + padding;
      const maxRight = Math.min(chartRect.right, window.innerWidth) - padding;

      const minTop = Math.max(chartRect.top, controlsRect.bottom, 0) + padding;

      const maxBottom = Math.min(chartRect.bottom, window.innerHeight) - padding;

      // ensure tooltip fits horizontally
      const availableWidth = Math.max(0, maxRight - minLeft);

      tooltip.style('max-widt', availableWidth + 'px');

      const tooltipWidth = tooltipNode.offsetWidth;
      const tooltipHeight = tooltipNode.offsetHeight;

      // default position: right of cursor
      let left = mouseX + offset;

      // move left when insufficient space
      if (left + tooltipWidth > maxRight) {
        left = mouseX - tooltipWidth - offset;
      }

      // keep within chart boundaries
      left = Math.max(minLeft, Math.min(left, maxRight - tooltipWidth));

      // default position: below cursor
      let top = mouseY + offset;

      // move above cursor when insufficient space
      if (top + tooltipHeight > maxBottom) {
        top = mouseY - tooltipHeight - offset;
      }

      // keep within available chart height
      top = Math.max(minTop, Math.min(top, maxBottom - tooltipHeight));

      // show tooltip
      tooltip
        .style('left', left + 'px')
        .style('top', top + 'px')
        .style('visibility', 'visible')

    })

    // hover-over deactiveren
    .on('mouseout', function (d) {

      // restore visibility of all events
      circles.attr('opacity', 1);

      // hide tooltip
      tooltip.style('visibility', 'hidden');
    });

        // navigatievenster
    const overviewWidth = innerWidth * 0.24;
    const overviewHeight = innerHeight * 0.18;

    const overviewX = innerWidth * 0.74;
    const overviewY = 10;

    const overviewGroup = g
      .append('g')
      .attr(
        'transform',
        `translate(${overviewX},${overviewY})`,)
      .style('pointer-events', 'none');

    // witte achtergrond
    overviewGroup
        .append('rect')
        .attr('width', overviewWidth)
        .attr('height', overviewHeight)
        .attr('fill', 'white')
        .attr('fill-opacity', 0.8)
        .attr('stroke', '#666');

    // schaal voor tijd in het navigatievenster
    const overviewXScale = scaleTime()
      .domain(xScale.domain())
      .range([0, overviewWidth]);
      
    // schaal voor cases in het navigatievenster
    const overviewYScale = scaleBand()
      .domain(yScale.domain())
      .range([0, overviewHeight]);

    // alle events klein weergeven
    const overviewCircles = overviewGroup
      .selectAll('.overviewCircle')
      .data(data)
      .enter()
      .append('circle')
      .attr('class', 'overviewCircle')
      .attr('cx', (d) => overviewXScale(xValue(d)),)
      .attr('cy', (d) => overviewYScale(yValue(d)) + overviewYScale.bandwidth() / 2,)
      .attr('r', 0.7)
      .attr('fill', (d) => colorScale(activityValue(d)),)
      .attr('opacity', 0.6);

    const viewport = overviewGroup
        .append('rect')
        .attr('x',0)
        .attr('y',0)
        .attr('width',overviewWidth)
        .attr('height', overviewHeight)
        .attr('fill', 'white')
        .attr('fill-opacity', 0.08)
        .attr('stroke', '#222')
        .attr('stroke-width', 2);


    // zoomgedrag toevoegen
    const zoomBehavior = zoom()
    .scaleExtent([1,50])
    .extent([[0,0],[innerWidth,innerHeight],])
    .translateExtent([[0,0],[innerWidth,innerHeight],])
    .on('zoom', function() {
      const transform = d3.event.transform;

      // ingezoomde schaal voor x-as
      const zoomedxScale = transform.rescaleX(xScale);

      // ingezoomde schaal voor y-as
      const zoomedyScale = yScale
        .copy()
        .range([
          transform.applyY(0),
          transform.applyY(innerHeight),
        ]);

      // grootte van de geleidelijk aanpassen
      const newRadius = Math.min(4.5, 2 + Math.log2(transform.k)*0.5,);

      // horizontale positie van de bolletjes aanpassen
      circles.attr(
        'cx', 
        (d) => zoomedxScale(xValue(d)),
      );
    
      // verticale positie van de bolletjes aanpassen
      circles.attr(
        'cy',
        (d) => zoomedyScale(yValue(d)) + zoomedyScale.bandwidth() / 2,
      );

      // grootte van de bolletjes aanpassen
      circles.attr('r', newRadius);

      // x-as aanpasen aan nieuwue tijdsperiode
      xAxisGroup.call(
        axisBottom(zoomedxScale)
        .tickFormat(getTimeTickFormat())
      );

      // bepalen welke case labels zichtbaar mogen zijn (y-as)
       const visibleLabels = getZoomCaseLabels(zoomedyScale);
       
       // y-as aanpassen aan nieuwe schaal
       yAxisGroup.call(
        axisLeft(zoomedyScale)
          .tickValues(visibleLabels),
      ); 

      // verticale lijn van de y-as begrenzen
      yAxisGroup
        .select('.domain')
        .attr('d',`M0.5,0V${innerHeight}`);

      const viewportX =
        transform.invertX(0) / innerWidth * overviewWidth;
      
      const viewportY =
        transform.invertY(0) / innerHeight * overviewHeight;
      
      const viewportWidth =
        overviewWidth / transform.k;
      
      const viewportHeight =
        overviewHeight / transform.k;
      
      viewport
        .attr('x', viewportX)
        .attr('y', viewportY)
        .attr('width', viewportWidth)
        .attr('height', viewportHeight);
    });

    plotGroup.call(zoomBehavior);

    select('#resetZoom').on('click', function() {
      plotGroup.call(
        zoomBehavior.transform,
        d3.zoomIdentity,
      );
    });

  // REAGEREN OP SORTEEROPTIES
  
  // switch between absolute and relative time mode
  select ('#timeMode').on('change', function() {
    timeMode = this.value;

    // determine the new time domain
    const newXDomain = extent(data, xValue);

    // update main x scale
    xScale.domain(newXDomain);

    // update overview x scale
    overviewXScale.domain(newXDomain);

    // reposition events in the overview
    overviewCircles.attr(
      'cx',
      (d) => overviewXScale(xValue(d))
    );

    // reset zoom and update main visualization
    plotGroup.call(
      zoomBehavior.transform,
      d3.zoomIdentity
    );
  });

  // update case sorting

  function updateCaseSorting() {

    const selectedSort =
      select('#sortSelect').property('value');

    const selectedDirection =
      select('#sortDirection').property('value');

    // Determine new case order
    const sortedCases = sortCases(
      selectedSort,
      selectedDirection
    );

    // Update main visualization
    yScale.domain(sortedCases);

    // Update overview navigator
    overviewYScale.domain(sortedCases);

    overviewCircles.attr(
      'cy',
      (d) =>
        overviewYScale(yValue(d)) +
        overviewYScale.bandwidth() / 2
    );

    // Reset zoom and redraw positions
    plotGroup.call(
      zoomBehavior.transform,
      d3.zoomIdentity
    );

    // Preserve filtered case view after sorting

    if (select('#showFilteredCases').property('checked')) {
      updateActivityHighlight();
    }
  }

  // Listen to both dropdowns
  select('#sortSelect').on('change', updateCaseSorting);

  select('#sortDirection').on('change', updateCaseSorting);

 // CASE FILTER SETTINGS

  // case duration filter settings

  const durationByCase = new Map();

  caseInfo.forEach((info,caseName) => {
    const durationDays = (info.end - info.start) / (1000*60*60*24);

    durationByCase.set(caseName, durationDays);
  });

  const allDurations = Array.from(
    durationByCase.values()).sort(d3.ascending);

  const minimumDuration = d3.min(allDurations);
  const maximumDuration = d3.max(allDurations);

  const q1Duration = d3.quantile(allDurations, 0.25);
  const q3Duration = d3.quantile(allDurations, 0.75);

  let selectedMinDuration = minimumDuration;
  let selectedMaxDuration = maximumDuration;


  // nonlinear case duration slider

  const durationSliderSteps = 1000;
  const durationPivotPosition = 0.75;

  const durationPivot = q3Duration;

  function sliderToDuration(position){
    const p = position / durationSliderSteps;

    if (p <= durationPivotPosition) {
      if (durationPivot === minimumDuration) {
        return minimumDuration;
      }

      return minimumDuration +
        (p / durationPivotPosition) *
        (durationPivot - minimumDuration);
    }

    return durationPivot +
      ((p - durationPivotPosition) /
        (1 - durationPivotPosition)) *
      (maximumDuration - durationPivot);
  }

  function durationToSlider(duration) {

    if (duration <= durationPivot) {
      if (durationPivot === minimumDuration) {
        return 0;
      }

      return (
        (duration - minimumDuration) /
        (durationPivot - minimumDuration))
        * durationPivotPosition * durationSliderSteps;
    }

    if (maximumDuration === durationPivot) {
      return durationSliderSteps;
    }

    return (
      durationPivotPosition +
      ((duration - durationPivot) /
        (maximumDuration - durationPivot)) *
        (1 - durationPivotPosition))
        * durationSliderSteps;
  }

  // DURATION SLIDER LABELS

  const durationLabels = [
    minimumDuration,
    q1Duration,
    q3Duration,
    maximumDuration
  ];

  const durationLabelContainer =
    document.getElementById('durationSliderLabels');

  // Clear existing labels
  durationLabelContainer.innerHTML = '';

  const displayedLabels = [];

  durationLabels.forEach((duration) => {

    const position = durationToSlider(duration);
    const percentage = position / durationSliderSteps * 100;

    // Avoid overlapping labels
    const overlaps = displayedLabels.some(existing =>
      Math.abs(existing - percentage) < 12
    );

    if (overlaps) return;

    displayedLabels.push(percentage);

    const label = document.createElement('span');
    label.className = 'durationSliderLabel';

    label.textContent = Number(duration.toFixed(1));

    label.style.left = percentage + '%';

    if (percentage < 6) {
      label.style.transform = 'translateX(0)';
    } else if (percentage > 94) {
      label.style.transform = 'translateX(-100%)';
    }

    durationLabelContainer.appendChild(label);

  });

  // input elements

  const minDurationInput =
    document.getElementById('minDuration');

  const maxDurationInput =
    document.getElementById('maxDuration');

  const minDurationSlider =
    document.getElementById('minDurationSlider');
  
  const maxDurationSlider =
    document.getElementById('maxDurationSlider');

  const durationSelectedRange =
    document.querySelector('.durationSliderSelected');

  // synchronize controls

  function syncDurationControls() {
    minDurationInput.value =
      selectedMinDuration.toFixed(1);

    maxDurationInput.value =
      selectedMaxDuration.toFixed(1);

    const minPosition =
      durationToSlider(selectedMinDuration);

    const maxPosition =
      durationToSlider(selectedMaxDuration);

    minDurationSlider.value = minPosition;
    maxDurationSlider.value = maxPosition;

    durationSelectedRange.style.left =
      (minPosition / durationSliderSteps * 100) + '%';
    
      durationSelectedRange.style.width =
        ((maxPosition - minPosition) /
          durationSliderSteps * 100) + '%';
  }

  // minimum slider

  minDurationSlider.addEventListener('input', function() {

    selectedMinDuration = Math.min(
      sliderToDuration(Number(this.value)),
      selectedMaxDuration
    );

    syncDurationControls();
    updateActivityHighlight();
  });

  // maximum slider

  maxDurationSlider.addEventListener('input', function() {

    selectedMaxDuration = Math.max(
      sliderToDuration(Number(this.value)),
      selectedMinDuration
    );

    syncDurationControls();
    updateActivityHighlight();
  });

  // Manual minimum input

  minDurationInput.addEventListener('change', function() {

    const value = Number(this.value);

    if (this.value.trim() !== '' &&
        Number.isFinite(value)) {
          
      selectedMinDuration = Math.max(
        minimumDuration, 
        Math.min(value, selectedMaxDuration)
      );
    }

    syncDurationControls();
    updateActivityHighlight();
  });

  // Manual maximum input

  maxDurationInput.addEventListener('change', function() {

    const value = Number(this.value);

    if (this.value.trim() !== '' &&
        Number.isFinite(value)) {
          
      selectedMaxDuration = Math.min(
        maximumDuration,
        Math.max(value, selectedMinDuration)
      );
    }

    syncDurationControls();
    updateActivityHighlight();
  });

  // Initialize duration slider

  syncDurationControls();

  // NUMBER OF EVENTS FILTER SETTINGS
  const allEventCounts = Array.from(caseInfo.values())
    .map(info => info.eventCount);
  
  const minimumEventCount = d3.min(allEventCounts);
  const maximumEventCount = d3.max(allEventCounts);

  // DEFAULT FILTER MODE
  let eventCountMode = 'range';

  // SELECTED RANGE
  let selectedMinEventCount = minimumEventCount;
  let selectedMaxEventCount = maximumEventCount;

  // SELECTED EXACT NUMBER
  let selectedExactEventCount = minimumEventCount;

  // EVENT COUNTE FILTER ELEMENTS
  const eventCountModeInputs =
    document.querySelectorAll(
      'input[name="eventCountMode"]'
    );

  const eventCountRangeControls =
    document.getElementById('eventCountRangeControls');
  
  const eventCountExactControls =
    document.getElementById('eventCountExactControls');

  // RANGE INPUTS
  const minEventCountInput =
    document.getElementById('minEventCount');

  const maxEventCountInput =
    document.getElementById('maxEventCount');
  
  const minEventCountSlider =
    document.getElementById('minEventCountSlider');
  
  const maxEventCountSlider =
    document.getElementById('maxEventCountSlider');
  
  const eventCountSelectedRange =
    document.getElementById('eventCountSliderSelected');

  const eventCountLabelContainer =
    document.getElementById('eventCountSliderLabels');

  // EXACT NUMBER INPUTS
  const exactEventCountInput =
    document.getElementById('exactEventCount');

  const exactEventCountSlider =
    document.getElementById('exactEventCountSlider');

  const exactEventCountLabelContainer =
    document.getElementById('exactEventCountSliderLabels');

  
  // SET EVENT COUNT LIMITS

  [
    minEventCountInput,
    maxEventCountInput,
    minEventCountSlider,
    maxEventCountSlider,
    exactEventCountInput,
    exactEventCountSlider
  ].forEach(element => {

    element.min = minimumEventCount;
    element.max = maximumEventCount;
    element.step = 1;

    element.disabled =
      minimumEventCount === maximumEventCount;

  });

  // EVENT COUNT SLIDER LABELS

  const eventCountRange =
    maximumEventCount - minimumEventCount;

  function eventCountToPercentage(count) {

    if (eventCountRange === 0) {
      return 0;
    }

    return (
      (count - minimumEventCount) /
      eventCountRange
    ) * 100;

  }

  const eventCountLabels = Array.from(new Set([

    minimumEventCount,

    Math.round(minimumEventCount + eventCountRange / 3),

    Math.round(minimumEventCount + eventCountRange * 2 / 3),

    maximumEventCount

  ]));


  function renderEventCountLabels(container) {

    container.innerHTML = '';

    eventCountLabels.forEach(count => {

      const label = document.createElement('span');

      label.className = 'durationSliderLabel';
      label.textContent = count;

      const percentage =
        eventCountToPercentage(count);

      label.style.left = percentage + '%';

      if (percentage === 0) {
        label.style.transform = 'translateX(0)';
      } else if (percentage === 100) {
        label.style.transform = 'translateX(-100%)';
      } else {
        label.style.transform = 'translateX(-50%)';
      }

      container.appendChild(label);

    });
  }


  // ADD LABELS TO BOTH SLIDERS

  renderEventCountLabels(eventCountLabelContainer);
  renderEventCountLabels(exactEventCountLabelContainer);

  // SYNCHRONIZE EVENT COUNT CONTROLS

  function syncEventCountControls() {

    // Update selected filter mode

    eventCountModeInputs.forEach(input => {
      input.checked =
        input.value === eventCountMode;
    });


    // Show active filter controls

    eventCountRangeControls.hidden = eventCountMode !== 'range';
    eventCountExactControls.hidden = eventCountMode !== 'exact';


    // Synchronize range inputs

    minEventCountInput.value = selectedMinEventCount;
    maxEventCountInput.value = selectedMaxEventCount;
    minEventCountSlider.value = selectedMinEventCount;
    maxEventCountSlider.value = selectedMaxEventCount;

    // Update selected range on slider

    const minPosition = eventCountToPercentage(selectedMinEventCount);

    const maxPosition = eventCountRange === 0
      ? 100
      : eventCountToPercentage(selectedMaxEventCount);

    eventCountSelectedRange.style.left = minPosition + '%';
    eventCountSelectedRange.style.width = (maxPosition - minPosition) + '%';


    // Keep slider handles accessible

    minEventCountSlider.style.zIndex = '4';

    maxEventCountSlider.style.zIndex =
      selectedMinEventCount === minimumEventCount &&
      selectedMaxEventCount === minimumEventCount
        ? '5'
        : '3';


    // Synchronize exact number inputs

    exactEventCountInput.value = selectedExactEventCount;

    exactEventCountSlider.value = selectedExactEventCount;

  }

  // CHANGE EVENT COUNT FILTER MODE

  eventCountModeInputs.forEach(input => {

    input.addEventListener('change', function() {

      if (this.checked) {

        eventCountMode = this.value;

        syncEventCountControls();
        updateActivityHighlight();

      }
    });
  });

  // MINIMUM EVENT COUNT SLIDER

  minEventCountSlider.addEventListener('input', function() {

    selectedMinEventCount = Math.min(
      Number(this.value),
      selectedMaxEventCount
    );

    syncEventCountControls();
    updateActivityHighlight();

  });


  // MAXIMUM EVENT COUNT SLIDER

  maxEventCountSlider.addEventListener('input', function() {

    selectedMaxEventCount = Math.max(
      Number(this.value),
      selectedMinEventCount
    );

    syncEventCountControls();
    updateActivityHighlight();

  });


  // MANUAL MINIMUM EVENT COUNT INPUT

  minEventCountInput.addEventListener('change', function() {

    const value = Number(this.value);

    if (
      this.value.trim() !== '' &&
      Number.isFinite(value)
    ) {

      selectedMinEventCount = Math.max(
        minimumEventCount,
        Math.min(
          Math.round(value),
          selectedMaxEventCount
        )
      );

    }

    syncEventCountControls();
    updateActivityHighlight();

  });


  // MANUAL MAXIMUM EVENT COUNT INPUT

  maxEventCountInput.addEventListener('change', function() {

    const value = Number(this.value);

    if (
      this.value.trim() !== '' &&
      Number.isFinite(value)
    ) {

      selectedMaxEventCount = Math.min(
        maximumEventCount,
        Math.max(
          Math.round(value),
          selectedMinEventCount
        )
      );

    }

    syncEventCountControls();
    updateActivityHighlight();

  });

  // EXACT EVENT COUNT SLIDER

  exactEventCountSlider.addEventListener('input', function() {

    selectedExactEventCount =
      Number(this.value);

    syncEventCountControls();
    updateActivityHighlight();

  });


  // MANUAL EXACT EVENT COUNT INPUT

  exactEventCountInput.addEventListener('change', function() {

    const value = Number(this.value);

    if (
      this.value.trim() !== '' &&
      Number.isFinite(value)
    ) {

      selectedExactEventCount = Math.max(
        minimumEventCount,
        Math.min(
          Math.round(value),
          maximumEventCount
        )
      );

    }

    syncEventCountControls();
    updateActivityHighlight();

  });


  // INITIALIZE EVENT COUNT FILTER

  syncEventCountControls();

  // RESET CASE FILTERS

  document.getElementById('resetCaseFilters')
    .addEventListener('click', function() {

      // reset case duration to its original range
      selectedMinDuration = minimumDuration;
      selectedMaxDuration = maximumDuration;

      // reset number of events
      eventCountMode = 'range';

      selectedMinEventCount = minimumEventCount;
      selectedMaxEventCount = maximumEventCount;

      selectedExactEventCount = minimumEventCount;

      // synchronize filter controls
      syncDurationControls();
      syncEventCountControls();

      // update highlighting and key numbers
      updateActivityHighlight();

    });


  // KEY NUMBERS

  const totalCasesElement =
    document.getElementById('totalCases');

  const matchingCasesElement =
    document.getElementById('matchingCases');

  const highlightedCasesElement =
    document.getElementById('highlightedCases');

  totalCasesElement.textContent = cases.length;

  // TIME STATISTICS ELEMENTS

const minimumTimeElement =
  document.getElementById('minimumTime');

const maximumTimeElement =
  document.getElementById('maximumTime');

const meanTimeElement =
  document.getElementById('meanTime');

const medianTimeElement =
  document.getElementById('medianTime');

const timeStatisticsMessage =
  document.getElementById('timeStatisticsMessage');

const timeStatisticsCaseCount =
  document.getElementById('timeStatisticsCaseCount');


// SELECTED ACTIVITY ELEMENTS

const timeActivityPair =
  document.getElementById('timeActivityPair');

const timeActivityNameA =
  document.getElementById('timeActivityNameA');

const timeActivityNameB =
  document.getElementById('timeActivityNameB');

const timeActivityDotA =
  document.getElementById('timeActivityDotA');

const timeActivityDotB =
  document.getElementById('timeActivityDotB');

// CLEAR TIME STATISTICS VALUES
function clearTimeStatisticsValues() {
  minimumTimeElement.textContent = '—';
  maximumTimeElement.textContent = '—';
  meanTimeElement.textContent = '—';
  medianTimeElement.textContent = '—';
}

// CALCULATE TIME STATISTICS

function updateTimeStatistics(caseMatches) {

  // CHECK NUMBER OF SELECTED ACTIVITIES

  if (selectedActivities.size !== 2) {

    clearTimeStatisticsValues();

    timeActivityPair.hidden = true;

    timeStatisticsMessage.hidden = false;

    timeStatisticsMessage.textContent =
      'Select exactly two activities to compare their timing.';

    timeStatisticsCaseCount.textContent =
      'Based on — cases';

    return;

  }


  // RETRIEVE SELECTED ACTIVITIES

  const [activityA, activityB] =
    Array.from(selectedActivities);


  // DISPLAY SELECTED ACTIVITIES

  timeActivityNameA.textContent = activityA;

  timeActivityNameB.textContent = activityB;

  timeActivityDotA.style.background =
    colorScale(activityA);

  timeActivityDotB.style.background =
    colorScale(activityB);

  timeStatisticsMessage.hidden = true;

  timeActivityPair.hidden = false;


  // STORE ONE TIME DIFFERENCE PER CASE

  const timeDifferences = [];


  // LOOP THROUGH ALL CASES

  eventsByCase.forEach((caseEvents, caseName) => {

    // RESPECT THE CASE FILTERS

    if (!caseMatches(caseEvents[0])) {
      return;
    }


    // FIND FIRST OCCURRENCE OF ACTIVITY A

    const firstEventA = caseEvents.find(event =>
      activityValue(event) === activityA
    );


    // FIND FIRST OCCURRENCE OF ACTIVITY B

    const firstEventB = caseEvents.find(event =>
      activityValue(event) === activityB
    );


    // BOTH ACTIVITIES MUST OCCUR IN THE CASE

    if (!firstEventA || !firstEventB) {
      return;
    }


    // CALCULATE ABSOLUTE TIME DIFFERENCE

    const differenceMilliseconds = Math.abs(
      firstEventA.timestamp - firstEventB.timestamp
    );


    // CONVERT MILLISECONDS TO DAYS

    const differenceDays =
      differenceMilliseconds / (1000 * 60 * 60 * 24);


    // STORE VALID TIME DIFFERENCE

    if (Number.isFinite(differenceDays)) {
      timeDifferences.push(differenceDays);
    }

  });


  // DISPLAY NUMBER OF INCLUDED CASES

  timeStatisticsCaseCount.textContent =
    `Based on ${timeDifferences.length} ${
      timeDifferences.length === 1 ? 'case' : 'cases'
    }`;


  // NO MATCHING CASES

  if (timeDifferences.length === 0) {

    clearTimeStatisticsValues();

    return;

  }


  // CALCULATE SUMMARY STATISTICS

  const minimumTime = d3.min(timeDifferences);

  const maximumTime = d3.max(timeDifferences);

  const meanTime = d3.mean(timeDifferences);

  const medianTime = d3.median(timeDifferences);


  // UPDATE TIME STATISTICS

  minimumTimeElement.textContent =
    minimumTime.toFixed(1);

  maximumTimeElement.textContent =
    maximumTime.toFixed(1);

  meanTimeElement.textContent =
    meanTime.toFixed(1);

  medianTimeElement.textContent =
    medianTime.toFixed(1);

}

  // BEGIN FUNCTIE (VOOR HIGHLIGHT ACTIVITEITEN)
// COMBINED HIGHLIGHTING

let previousVisibleCases = null;

  const updateActivityHighlight = () => {

    const nothingSelected = selectedActivities.size === 0;

    const highlightStart =
      select('#highlightStart').property('checked');

    const highlightEnd =
      select('#highlightEnd').property('checked');

    const noEventFilter = !highlightStart && !highlightEnd;

    // CONTROLEREN OF CASE VOLDOET AAN FILTERS

    const caseMatches = (d) => {

      const caseName = d.CASE_concept_name;

      // CASE DURATION

      const duration = durationByCase.get(caseName);

      const durationMatches =
        Number.isFinite(duration) &&
        duration >= selectedMinDuration &&
        duration <= selectedMaxDuration;
      
      // NUMBER OF EVENTS

      const eventCount =
        caseInfo.get(caseName).eventCount;
      
      let eventCountMatches;

      // RANGE FILTER

      if (eventCountMode === 'range') {
        eventCountMatches =
          eventCount >= selectedMinEventCount &&
          eventCount <= selectedMaxEventCount;
      }

      // EXACT NUMBER FILTER
      else {
        eventCountMatches =
          eventCount === selectedExactEventCount;
      }

      // COMBINE CASE FILTERS

      return (
        durationMatches &&
        eventCountMatches
      );

    };

    // CONTROLEREN OF EVENT GEKLEURD MOET WORDEN

    const isHighlighted = (d) => {
    const caseName = d.CASE_concept_name;

    // CHECK CASE ACTIVITY SELECTION
    const caseActivityMatches =
      caseMatchesActivities(caseName);

    // CHECK INDIVIDUAL EVENT ACTIVITY
    const activityMatches =
      nothingSelected ||
      selectedActivities.has(activityValue(d));

    // CHECK EVENT POSITION
    const positionMatches =
      noEventFilter ||
      (highlightStart && startEvents.has(d)) ||
      (highlightEnd && endEvents.has(d));

    // COMBINE ALL CONDITIONS
    return (
      caseMatches(d) &&
      caseActivityMatches &&
      activityMatches &&
      positionMatches
    );

  };

  // CALCULATE CASE AND EVENT COUNTS PER ACTIVITY

  const activityStatistics = new Map();

  activities.forEach(activity => {
    activityStatistics.set(activity, {
      cases: new Set(),
      events: 0
    });
  });

  // CALCULATE STATISTICS FOR MATCHING CASES

  eventsByCase.forEach((caseEvents, caseName) => {
    // Respect case duration and number of events
    if (!caseMatches(caseEvents[0])) {
      return;
    }

    // Respect selected activities and ANY / ALL
    if (!caseMatchesActivities(caseName)) {
      return;
    }

    // Count all events within the matching case

    caseEvents.forEach(event => {
      const activity = activityValue(event);
      const statistics =
        activityStatistics.get(activity);

      // Count individual events
      statistics.events += 1;

      // Count unique cases
      statistics.cases.add(caseName);
    });
  });


    // UPDATE ACTIVITY LEGEND COUNTS

    legendCounts.text(activity => {
      const statistics =
        activityStatistics.get(activity);
      return `${statistics.cases.size} / ${statistics.events}`;
    });

    // COUNT CASES MATCHING CASE FILTERS
    const matchingCaseNames = new Set(
      data
        .filter(d => caseMatches(d))
        .map(d => d.CASE_concept_name)
    );

    // COUNT CASES WITH HIGHLIGHTED EVENTS
    const highlightedCaseNames = new Set(
      data
        .filter(d => isHighlighted(d))
        .map(d => d.CASE_concept_name)
    );

    // UPDATE KEY NUMBERS

    matchingCasesElement.textContent =
      matchingCaseNames.size;
    
    highlightedCasesElement.textContent =
      highlightedCaseNames.size;
    
    // UPDATE TIME STATISTICS

    updateTimeStatistics(caseMatches);


// SHOW ONLY MATCHING CASES

const showOnlyFiltered =
  select('#showFilteredCases').property('checked');

// Keep the current sorting settings

const selectedSort =
  select('#sortSelect').property('value');

const selectedDirection =
  select('#sortDirection').property('value');

const sortedCases = sortCases(
  selectedSort,
  selectedDirection
);

// FIND CASES MATCHING THE ACTIVITY SELECTION

const activityCaseNames = new Set(
  cases.filter(caseName =>
    caseMatchesActivities(caseName)
  )
);

// Combine case filters and activity selection

const visibleCases = showOnlyFiltered
  ? sortedCases.filter(caseName =>
      matchingCaseNames.has(caseName) &&
      activityCaseNames.has(caseName)
    )
  : sortedCases;

// Create a set for checking visibility

const visibleCaseNames = new Set(visibleCases);

    // Update Y scales

    yScale.domain(visibleCases);
    overviewYScale.domain(visibleCases);

    // Hide events belonging to excluded cases

    circles.style('display', d =>
      !showOnlyFiltered ||
      visibleCaseNames.has(d.CASE_concept_name)
        ? null
        : 'none'
    );

    overviewCircles.style('display', d =>
      !showOnlyFiltered ||
      visibleCaseNames.has(d.CASE_concept_name)
        ? null
        : 'none'
    );

    // Update overview positions

    overviewCircles.attr(
      'cy',
      d => {
        const y = overviewYScale(yValue(d));

        return y === undefined
          ? -10
          : y + overviewYScale.bandwidth() / 2;
      }
    );

    // Reset zoom when the visible case set changes

    const currentVisibleCases = visibleCases.join('\u0000');

    if (currentVisibleCases !== previousVisibleCases) {
      previousVisibleCases = currentVisibleCases;

      plotGroup.call(
        zoomBehavior.transform,
        d3.zoomIdentity
      );
    }


    // KLEUREN HOOFDVISUALISATIE

    circles.attr('fill', (d) => {

      return isHighlighted(d)
        ? colorScale(activityValue(d))
        : '#d3d3d3';

    });

    // KLEUREN NAVIGATIEVENSTER

    overviewCircles.attr('fill', (d) => {

      return isHighlighted(d)
        ? colorScale(activityValue(d))
        : '#d3d3d3';

    });

    // OORSPRONKELIJKE TEKENVOLGORDE HERSTELLEN

    circles.order();
    overviewCircles.order();

    // GESELECTEERDE EVENTS NAAR VOREN BRENGEN

    circles
      .filter((d) => isHighlighted(d))
      .raise();

    overviewCircles
      .filter((d) => isHighlighted(d))
      .raise();

    // ACTIVITY LEGEND BIJWERKEN
    // fade only the activity labels

    legendItems
      .select('.legendLabel')
      .style('opacity', activity => {

        return nothingSelected || 
          selectedActivities.has(activity)
            ? 1
            : 0.3;
      })
      .style('font-weight', activity => {

        return !nothingSelected &&
          selectedActivities.has(activity)
            ? '600'
            : '400';
      });

      // fade only the activity circles

      legendItems
        .select('svg')
        .style('opacity', activity => {
          return nothingSelected || 
            selectedActivities.has(activity)
              ? 1
              : 0.3;
        });

      // keep all activity counts fully visible

      legendCounts
        .style('opacity',1)
        .style('font-weight', 'normal');
  };

  // EINDE FUNCTIE (VOOR HIGHLIGHT ACTIVITEITEN)

  // meerdere activiteiten kunnen seelcteren
  legendItems.on('click', function(activity) {
    if (selectedActivities.has(activity)) {
      selectedActivities.delete(activity);
    } else {
      selectedActivities.add(activity);
    }
    updateActivityHighlight();
  });

  select('#resetActivities').on('click', function() {
    selectedActivities.clear();
    updateActivityHighlight();
  });

  // CHANGE ACTIVITY MATCH MODE
  document.querySelectorAll(
    'input[name="activityMatchMode"]'
  ).forEach(input => {

    input.addEventListener('change', function() {
      if (this.checked) {
        activityMatchMode = this.value;
        updateActivityHighlight();
      }
    });
  });

  select('#highlightStart').on('change', function() {
  updateActivityHighlight();
});

select('#highlightEnd').on('change', function() {
  updateActivityHighlight();
});

// TOGGLE FILTERED CASE VIEW

select('#showFilteredCases').on('change', function() {
  updateActivityHighlight();
});

// INITIALIZE KEY NUMBERS AN DHIGHLIGHTING

updateActivityHighlight();

  });




