'use strict';

/**
 * Centralised College Location Configuration for
 * Vidyalankar Institute of Technology (VIT), Mumbai.
 *
 * Shared by both the browser frontend (/locations.js) and
 * the Node.js / Vercel backend (require('../public/locations.js')).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.VIT_LOCATIONS = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  const categories = [
    {
      label: 'Campus and Common Areas',
      locations: [
        'College Main Gate',
        'VP Building',
        'College Ground',
        'Basketball Ground',
        'CCD',
        'Canteen',
        'M Block Canteen',
        'Innovation Lounge',
      ],
    },
    {
      label: 'Buildings and Blocks',
      locations: [
        'A Block',
        'B Block',
        'C Block',
        'D Block',
        'E Block',
        'F Block',
        'Y Block',
        'M Block',
      ],
    },
    {
      label: 'Libraries and Study Areas',
      locations: [
        'Y Block VSIT Library',
        'Library',
        'Reading Room',
      ],
    },
    {
      label: 'Computer Labs and Classrooms',
      locations: [
        'CC Lab',
        'L 01',
        'L 02',
        'L 03',
        'L 04',
        'L 05',
        'L 06',
        'L 07',
        'L 08',
        'L 09',
        'L 10',
        'L 11',
        'L 12',
        'L 13',
        'L 14',
      ],
    },
    {
      label: 'M Block – Floors and Locations',
      locations: [
        'M Block First Floor',
        'M Block Second Floor',
        'M Block Third Floor',
        'M Block Fourth Floor',
        'M Block Fifth Floor',
        'M 101',
        'M 201 Lab',
        'M 401',
        'M 411',
        'M 414',
        'M 509',
        'M 510',
        'M 512',
        'M 516',
      ],
    },
    {
      label: 'Departments',
      locations: [
        'Placement Cell',
        'CMPN Department',
        'EXCS Department',
        'EXTC Department',
        'BIOM Department',
        'INFT Department',
        'FE Department',
      ],
    },
  ];

  const all = [];
  const seen = new Set();
  for (const cat of categories) {
    for (const loc of cat.locations) {
      if (!seen.has(loc)) {
        seen.add(loc);
        all.push(loc);
      }
    }
  }

  function isValidLocation(value) {
    return typeof value === 'string' && seen.has(value.trim());
  }

  return {
    college: 'Vidyalankar Institute of Technology (VIT), Mumbai',
    categories,
    all,
    isValidLocation,
  };
}));
