export interface USCityData {
  name: string;
  zipCodes: string[];
  lat: number;
  lng: number;
}

export interface USStateData {
  code: string;
  name: string;
  lat: number;
  lng: number;
  cities: USCityData[];
}

export const US_STATES: USStateData[] = [
  {
    code: 'AL',
    name: 'Alabama',
    lat: 32.806671,
    lng: -86.79113,
    cities: [
      { name: 'Birmingham', zipCodes: ['35203', '35205', '35209'], lat: 33.5186, lng: -86.8104 },
      { name: 'Montgomery', zipCodes: ['36104', '36106', '36117'], lat: 32.3792, lng: -86.3077 },
      { name: 'Huntsville', zipCodes: ['35801', '35802', '35806'], lat: 34.7304, lng: -86.5861 },
    ],
  },
  {
    code: 'AK',
    name: 'Alaska',
    lat: 61.370716,
    lng: -152.404419,
    cities: [
      { name: 'Anchorage', zipCodes: ['99501', '99503', '99515'], lat: 61.2181, lng: -149.9003 },
      { name: 'Fairbanks', zipCodes: ['99701', '99709'], lat: 64.8378, lng: -147.7164 },
    ],
  },
  {
    code: 'AZ',
    name: 'Arizona',
    lat: 33.729759,
    lng: -111.431221,
    cities: [
      { name: 'Phoenix', zipCodes: ['85004', '85016', '85032'], lat: 33.4484, lng: -112.074 },
      { name: 'Tucson', zipCodes: ['85701', '85719'], lat: 32.2226, lng: -110.9747 },
      { name: 'Scottsdale', zipCodes: ['85251', '85255'], lat: 33.4942, lng: -111.9261 },
    ],
  },
  {
    code: 'AR',
    name: 'Arkansas',
    lat: 34.969704,
    lng: -92.373123,
    cities: [
      { name: 'Little Rock', zipCodes: ['72201', '72205', '72211'], lat: 34.7465, lng: -92.2896 },
      { name: 'Fayetteville', zipCodes: ['72701', '72703'], lat: 36.0822, lng: -94.1719 },
    ],
  },
  {
    code: 'CA',
    name: 'California',
    lat: 36.116203,
    lng: -119.681564,
    cities: [
      { name: 'Los Angeles', zipCodes: ['90001', '90012', '90028', '90069'], lat: 34.0522, lng: -118.2437 },
      { name: 'San Francisco', zipCodes: ['94102', '94105', '94109'], lat: 37.7749, lng: -122.4194 },
      { name: 'San Diego', zipCodes: ['92101', '92109', '92121'], lat: 32.7157, lng: -117.1611 },
      { name: 'Sacramento', zipCodes: ['95814', '95819'], lat: 38.5816, lng: -121.4944 },
    ],
  },
  {
    code: 'CO',
    name: 'Colorado',
    lat: 39.059811,
    lng: -105.311104,
    cities: [
      { name: 'Denver', zipCodes: ['80202', '80206', '80211'], lat: 39.7392, lng: -104.9903 },
      { name: 'Colorado Springs', zipCodes: ['80903', '80918'], lat: 38.8339, lng: -104.8214 },
    ],
  },
  {
    code: 'CT',
    name: 'Connecticut',
    lat: 41.597782,
    lng: -72.755371,
    cities: [
      { name: 'Hartford', zipCodes: ['06103', '06105'], lat: 41.7658, lng: -72.6734 },
      { name: 'Stamford', zipCodes: ['06901', '06902'], lat: 41.0534, lng: -73.5387 },
    ],
  },
  {
    code: 'DE',
    name: 'Delaware',
    lat: 39.318523,
    lng: -75.507141,
    cities: [
      { name: 'Wilmington', zipCodes: ['19801', '19806'], lat: 39.7391, lng: -75.5398 },
      { name: 'Dover', zipCodes: ['19901', '19904'], lat: 39.1582, lng: -75.5244 },
    ],
  },
  {
    code: 'FL',
    name: 'Florida',
    lat: 27.766279,
    lng: -81.686783,
    cities: [
      { name: 'Miami', zipCodes: ['33131', '33139', '33101'], lat: 25.7617, lng: -80.1918 },
      { name: 'Orlando', zipCodes: ['32801', '32819'], lat: 28.5383, lng: -81.3792 },
      { name: 'Tampa', zipCodes: ['33602', '33606'], lat: 27.9506, lng: -82.4572 },
      { name: 'Jacksonville', zipCodes: ['32202', '32207'], lat: 30.3322, lng: -81.6557 },
    ],
  },
  {
    code: 'GA',
    name: 'Georgia',
    lat: 33.040619,
    lng: -83.643074,
    cities: [
      { name: 'Atlanta', zipCodes: ['30303', '30308', '30309'], lat: 33.749, lng: -84.388 },
      { name: 'Savannah', zipCodes: ['31401', '31404'], lat: 32.0809, lng: -81.0912 },
    ],
  },
  {
    code: 'HI',
    name: 'Hawaii',
    lat: 21.094318,
    lng: -157.498337,
    cities: [
      { name: 'Honolulu', zipCodes: ['96813', '96815', '96822'], lat: 21.3069, lng: -157.8583 },
      { name: 'Kailua', zipCodes: ['96734'], lat: 21.4022, lng: -157.7394 },
    ],
  },
  {
    code: 'ID',
    name: 'Idaho',
    lat: 44.240459,
    lng: -114.478828,
    cities: [
      { name: 'Boise', zipCodes: ['83702', '83706'], lat: 43.615, lng: -116.2023 },
      { name: 'Meridian', zipCodes: ['83642', '83646'], lat: 43.6121, lng: -116.3915 },
    ],
  },
  {
    code: 'IL',
    name: 'Illinois',
    lat: 40.349457,
    lng: -88.986137,
    cities: [
      { name: 'Chicago', zipCodes: ['60601', '60611', '60614'], lat: 41.8781, lng: -87.6298 },
      { name: 'Springfield', zipCodes: ['62701', '62704'], lat: 39.7817, lng: -89.6501 },
    ],
  },
  {
    code: 'IN',
    name: 'Indiana',
    lat: 39.849426,
    lng: -86.258278,
    cities: [
      { name: 'Indianapolis', zipCodes: ['46204', '46220'], lat: 39.7684, lng: -86.1581 },
      { name: 'Fort Wayne', zipCodes: ['46802', '46805'], lat: 41.0793, lng: -85.1394 },
    ],
  },
  {
    code: 'IA',
    name: 'Iowa',
    lat: 42.011539,
    lng: -93.210526,
    cities: [
      { name: 'Des Moines', zipCodes: ['50309', '50312'], lat: 41.5868, lng: -93.625 },
      { name: 'Cedar Rapids', zipCodes: ['52401', '52402'], lat: 41.9779, lng: -91.6656 },
    ],
  },
  {
    code: 'KS',
    name: 'Kansas',
    lat: 38.5266,
    lng: -96.726486,
    cities: [
      { name: 'Wichita', zipCodes: ['67202', '67208'], lat: 37.6872, lng: -97.3301 },
      { name: 'Overland Park', zipCodes: ['66210', '66212'], lat: 38.9822, lng: -94.6708 },
    ],
  },
  {
    code: 'KY',
    name: 'Kentucky',
    lat: 37.66814,
    lng: -84.670067,
    cities: [
      { name: 'Louisville', zipCodes: ['40202', '40207'], lat: 38.2527, lng: -85.7585 },
      { name: 'Lexington', zipCodes: ['40507', '40502'], lat: 38.0406, lng: -84.5037 },
    ],
  },
  {
    code: 'LA',
    name: 'Louisiana',
    lat: 31.169546,
    lng: -91.867805,
    cities: [
      { name: 'New Orleans', zipCodes: ['70112', '70130'], lat: 29.9511, lng: -90.0715 },
      { name: 'Baton Rouge', zipCodes: ['70801', '70808'], lat: 30.4515, lng: -91.1871 },
    ],
  },
  {
    code: 'ME',
    name: 'Maine',
    lat: 44.693947,
    lng: -69.381927,
    cities: [
      { name: 'Portland', zipCodes: ['04101', '04103'], lat: 43.6591, lng: -70.2568 },
      { name: 'Bangor', zipCodes: ['04401'], lat: 44.8016, lng: -68.7712 },
    ],
  },
  {
    code: 'MD',
    name: 'Maryland',
    lat: 39.063946,
    lng: -76.802101,
    cities: [
      { name: 'Baltimore', zipCodes: ['21201', '21202', '21230'], lat: 39.2904, lng: -76.6122 },
      { name: 'Bethesda', zipCodes: ['20814', '20817'], lat: 38.9847, lng: -77.0947 },
    ],
  },
  {
    code: 'MA',
    name: 'Massachusetts',
    lat: 42.230171,
    lng: -71.530106,
    cities: [
      { name: 'Boston', zipCodes: ['02108', '02116', '02199'], lat: 42.3601, lng: -71.0589 },
      { name: 'Worcester', zipCodes: ['01608', '01609'], lat: 42.2626, lng: -71.8023 },
    ],
  },
  {
    code: 'MI',
    name: 'Michigan',
    lat: 43.326618,
    lng: -84.536095,
    cities: [
      { name: 'Detroit', zipCodes: ['48201', '48226'], lat: 42.3314, lng: -83.0458 },
      { name: 'Grand Rapids', zipCodes: ['49503', '49504'], lat: 42.9634, lng: -85.6681 },
    ],
  },
  {
    code: 'MN',
    name: 'Minnesota',
    lat: 45.694454,
    lng: -93.900192,
    cities: [
      { name: 'Minneapolis', zipCodes: ['55401', '55403', '55408'], lat: 44.9778, lng: -93.265 },
      { name: 'St. Paul', zipCodes: ['55101', '55105'], lat: 44.9537, lng: -93.09 },
    ],
  },
  {
    code: 'MS',
    name: 'Mississippi',
    lat: 32.741646,
    lng: -89.678696,
    cities: [
      { name: 'Jackson', zipCodes: ['39201', '39206'], lat: 32.2988, lng: -90.1848 },
      { name: 'Biloxi', zipCodes: ['39530', '39531'], lat: 30.396, lng: -88.8853 },
    ],
  },
  {
    code: 'MO',
    name: 'Missouri',
    lat: 38.456085,
    lng: -92.288368,
    cities: [
      { name: 'Kansas City', zipCodes: ['64105', '64111'], lat: 39.0997, lng: -94.5786 },
      { name: 'St. Louis', zipCodes: ['63101', '63108'], lat: 38.627, lng: -90.1994 },
    ],
  },
  {
    code: 'MT',
    name: 'Montana',
    lat: 46.921925,
    lng: -110.454353,
    cities: [
      { name: 'Billings', zipCodes: ['59101', '59102'], lat: 45.7833, lng: -108.5007 },
      { name: 'Bozeman', zipCodes: ['59715', '59718'], lat: 45.677, lng: -111.0429 },
    ],
  },
  {
    code: 'NE',
    name: 'Nebraska',
    lat: 41.12537,
    lng: -98.268082,
    cities: [
      { name: 'Omaha', zipCodes: ['68102', '68114'], lat: 41.2565, lng: -95.9345 },
      { name: 'Lincoln', zipCodes: ['68508', '68510'], lat: 40.8136, lng: -96.7026 },
    ],
  },
  {
    code: 'NV',
    name: 'Nevada',
    lat: 38.313515,
    lng: -117.055374,
    cities: [
      { name: 'Las Vegas', zipCodes: ['89101', '89109', '89119'], lat: 36.1699, lng: -115.1398 },
      { name: 'Reno', zipCodes: ['89501', '89509'], lat: 39.5296, lng: -119.8138 },
    ],
  },
  {
    code: 'NH',
    name: 'New Hampshire',
    lat: 43.452492,
    lng: -71.563896,
    cities: [
      { name: 'Manchester', zipCodes: ['03101', '03104'], lat: 42.9956, lng: -71.4548 },
      { name: 'Nashua', zipCodes: ['03060', '03062'], lat: 42.7654, lng: -71.4676 },
    ],
  },
  {
    code: 'NJ',
    name: 'New Jersey',
    lat: 40.298904,
    lng: -74.521011,
    cities: [
      { name: 'Newark', zipCodes: ['07102', '07104'], lat: 40.7357, lng: -74.1724 },
      { name: 'Jersey City', zipCodes: ['07302', '07306'], lat: 40.7178, lng: -74.0431 },
      { name: 'Atlantic City', zipCodes: ['08401'], lat: 39.3643, lng: -74.4229 },
    ],
  },
  {
    code: 'NM',
    name: 'New Mexico',
    lat: 34.840515,
    lng: -106.248482,
    cities: [
      { name: 'Albuquerque', zipCodes: ['87102', '87106'], lat: 35.0844, lng: -106.6504 },
      { name: 'Santa Fe', zipCodes: ['87501', '87505'], lat: 35.687, lng: -105.9378 },
    ],
  },
  {
    code: 'NY',
    name: 'New York',
    lat: 42.165726,
    lng: -74.948051,
    cities: [
      { name: 'New York City', zipCodes: ['10001', '10019', '10022', '11201'], lat: 40.7128, lng: -74.006 },
      { name: 'Buffalo', zipCodes: ['14202', '14222'], lat: 42.8864, lng: -78.8784 },
      { name: 'Albany', zipCodes: ['12207', '12208'], lat: 42.6526, lng: -73.7562 },
    ],
  },
  {
    code: 'NC',
    name: 'North Carolina',
    lat: 35.630066,
    lng: -79.806419,
    cities: [
      { name: 'Charlotte', zipCodes: ['28202', '28204'], lat: 35.2271, lng: -80.8431 },
      { name: 'Raleigh', zipCodes: ['27601', '27607'], lat: 35.7796, lng: -78.6382 },
    ],
  },
  {
    code: 'ND',
    name: 'North Dakota',
    lat: 47.528912,
    lng: -99.784012,
    cities: [
      { name: 'Fargo', zipCodes: ['58102', '58103'], lat: 46.8772, lng: -96.7898 },
      { name: 'Bismarck', zipCodes: ['58501'], lat: 46.8083, lng: -100.7837 },
    ],
  },
  {
    code: 'OH',
    name: 'Ohio',
    lat: 40.388783,
    lng: -82.764915,
    cities: [
      { name: 'Columbus', zipCodes: ['43215', '43214'], lat: 39.9612, lng: -82.9988 },
      { name: 'Cleveland', zipCodes: ['44113', '44114'], lat: 41.4993, lng: -81.6944 },
      { name: 'Cincinnati', zipCodes: ['45202', '45208'], lat: 39.1031, lng: -84.512 },
    ],
  },
  {
    code: 'OK',
    name: 'Oklahoma',
    lat: 35.565342,
    lng: -96.928917,
    cities: [
      { name: 'Oklahoma City', zipCodes: ['73102', '73112'], lat: 35.4676, lng: -97.5164 },
      { name: 'Tulsa', zipCodes: ['74103', '74114'], lat: 36.154, lng: -95.9928 },
    ],
  },
  {
    code: 'OR',
    name: 'Oregon',
    lat: 44.572021,
    lng: -122.070938,
    cities: [
      { name: 'Portland', zipCodes: ['97204', '97209'], lat: 45.5152, lng: -122.6784 },
      { name: 'Eugene', zipCodes: ['97401', '97405'], lat: 44.0521, lng: -123.0868 },
    ],
  },
  {
    code: 'PA',
    name: 'Pennsylvania',
    lat: 40.590752,
    lng: -77.209755,
    cities: [
      { name: 'Philadelphia', zipCodes: ['19102', '19103', '19107'], lat: 39.9526, lng: -75.1652 },
      { name: 'Pittsburgh', zipCodes: ['15219', '15222'], lat: 40.4406, lng: -79.9959 },
    ],
  },
  {
    code: 'RI',
    name: 'Rhode Island',
    lat: 41.680893,
    lng: -71.51178,
    cities: [
      { name: 'Providence', zipCodes: ['02903', '02906'], lat: 41.824, lng: -71.4128 },
    ],
  },
  {
    code: 'SC',
    name: 'South Carolina',
    lat: 33.856892,
    lng: -80.945007,
    cities: [
      { name: 'Charleston', zipCodes: ['29401', '29403'], lat: 32.7765, lng: -79.9311 },
      { name: 'Columbia', zipCodes: ['29201', '29205'], lat: 34.0007, lng: -81.0348 },
    ],
  },
  {
    code: 'SD',
    name: 'South Dakota',
    lat: 44.299782,
    lng: -99.438828,
    cities: [
      { name: 'Sioux Falls', zipCodes: ['57104', '57106'], lat: 43.546, lng: -96.7313 },
    ],
  },
  {
    code: 'TN',
    name: 'Tennessee',
    lat: 35.747845,
    lng: -86.692345,
    cities: [
      { name: 'Nashville', zipCodes: ['37201', '37203', '37219'], lat: 36.1627, lng: -86.7816 },
      { name: 'Memphis', zipCodes: ['38103', '38104'], lat: 35.1495, lng: -90.049 },
    ],
  },
  {
    code: 'TX',
    name: 'Texas',
    lat: 31.054487,
    lng: -97.563461,
    cities: [
      { name: 'Houston', zipCodes: ['77002', '77006', '77019'], lat: 29.7604, lng: -95.3698 },
      { name: 'Dallas', zipCodes: ['75201', '75204', '75219'], lat: 32.7767, lng: -96.797 },
      { name: 'Austin', zipCodes: ['78701', '78704'], lat: 30.2672, lng: -97.7431 },
      { name: 'San Antonio', zipCodes: ['78205', '78209'], lat: 29.4241, lng: -98.4936 },
    ],
  },
  {
    code: 'UT',
    name: 'Utah',
    lat: 40.150032,
    lng: -111.862434,
    cities: [
      { name: 'Salt Lake City', zipCodes: ['84101', '84111'], lat: 40.7608, lng: -111.891 },
    ],
  },
  {
    code: 'VT',
    name: 'Vermont',
    lat: 44.045876,
    lng: -72.710686,
    cities: [
      { name: 'Burlington', zipCodes: ['05401'], lat: 44.4759, lng: -73.2121 },
    ],
  },
  {
    code: 'VA',
    name: 'Virginia',
    lat: 37.769337,
    lng: -78.169968,
    cities: [
      { name: 'Richmond', zipCodes: ['23219', '23220'], lat: 37.5407, lng: -77.436 },
      { name: 'Virginia Beach', zipCodes: ['23451', '23452'], lat: 36.8529, lng: -75.978 },
      { name: 'Arlington', zipCodes: ['22201', '22209'], lat: 38.8816, lng: -77.091 },
    ],
  },
  {
    code: 'WA',
    name: 'Washington',
    lat: 47.400902,
    lng: -121.490494,
    cities: [
      { name: 'Seattle', zipCodes: ['98101', '98104', '98121'], lat: 47.6062, lng: -122.3321 },
      { name: 'Bellevue', zipCodes: ['98004', '98005'], lat: 47.6101, lng: -122.2015 },
    ],
  },
  {
    code: 'WV',
    name: 'West Virginia',
    lat: 38.491226,
    lng: -80.954453,
    cities: [
      { name: 'Charleston', zipCodes: ['25301', '25302'], lat: 38.3498, lng: -81.6326 },
    ],
  },
  {
    code: 'WI',
    name: 'Wisconsin',
    lat: 44.268543,
    lng: -89.616508,
    cities: [
      { name: 'Milwaukee', zipCodes: ['53202', '53203'], lat: 43.0389, lng: -87.9065 },
      { name: 'Madison', zipCodes: ['53703', '53705'], lat: 43.0731, lng: -89.4012 },
    ],
  },
  {
    code: 'WY',
    name: 'Wyoming',
    lat: 42.755966,
    lng: -107.30249,
    cities: [
      { name: 'Cheyenne', zipCodes: ['82001'], lat: 41.14, lng: -104.8202 },
    ],
  },
  {
    code: 'DC',
    name: 'District of Columbia',
    lat: 38.9072,
    lng: -77.0369,
    cities: [
      { name: 'Washington', zipCodes: ['20001', '20005', '20036'], lat: 38.9072, lng: -77.0369 },
    ],
  },
];

export function getStateByCode(code: string): USStateData | undefined {
  return US_STATES.find((s) => s.code.toUpperCase() === code.toUpperCase());
}

export function getCitiesByState(code: string): USCityData[] {
  return getStateByCode(code)?.cities ?? [];
}
